import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.116.0";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...headers, "Content-Type": "application/json", "Cache-Control": "private, no-store", Vary: "Authorization" },
  });

const TEMPORARY_PASSWORD = "Asuncion123";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const url = Deno.env.get("SUPABASE_URL");
  const serviceRole = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceRole) return json({ error: "Admin reset service unavailable." }, 500);

  const authHeader = req.headers.get("Authorization") ?? "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
  if (!token) return json({ error: "Unauthorized." }, 401);

  const admin = createClient(url, serviceRole, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: userResult, error: userError } = await admin.auth.getUser(token);
  const callerId = userResult?.user?.id;
  if (userError || !callerId) return json({ error: "Unauthorized." }, 401);

  const { data: caller } = await admin
    .from("profiles")
    .select("role,account_status,admin_role")
    .eq("id", callerId)
    .maybeSingle();

  const superAdmin =
    caller?.role === "administrator" &&
    caller?.account_status === "active" &&
    caller?.admin_role === "super_administrator";

  let delegated = false;
  if (caller?.role === "staff_administrator" && caller?.account_status === "active") {
    const { data: permission } = await admin
      .from("administrator_permissions")
      .select("permission")
      .eq("administrator_id", callerId)
      .eq("permission", "password_resets.manage")
      .limit(1)
      .maybeSingle();
    delegated = Boolean(permission);
  }

  if (!superAdmin && !delegated) {
    return json({ error: "Password Reset permission required." }, 403);
  }

  const body = await req.json().catch(() => ({}));
  const action = String(body.action ?? "list");

  if (action === "request") {
    const userId = String(body.user_id ?? "");
    if (!userId) return json({ error: "User account is required." }, 400);

    const { data: target, error: targetError } = await admin
      .from("profiles")
      .select("id,full_name,account_status")
      .eq("id", userId)
      .maybeSingle();

    if (targetError) {
      return json({ error: "Could not verify the account." }, 500);
    }
    if (!target) {
      return json({ error: "User account not found." }, 404);
    }
    if (target.account_status !== "active") {
      return json({ error: "Only active accounts can request a password reset." }, 400);
    }

    const { data: existing, error: existingError } = await admin
      .from("password_reset_requests")
      .select("id,requested_at")
      .eq("user_id", userId)
      .eq("status", "pending")
      .limit(1)
      .maybeSingle();

    if (existingError) {
      return json({ error: "Could not check existing password reset requests." }, 500);
    }

    if (existing) {
      return json({
        ok: true,
        request_id: existing.id,
        already_pending: true,
        message: "A password reset request is already pending for this account.",
      });
    }

    const { data: created, error: createError } = await admin
      .from("password_reset_requests")
      .insert({ user_id: userId })
      .select("id,requested_at")
      .single();

    if (createError || !created) {
      return json({ error: "Could not create the password reset request." }, 500);
    }

    return json({
      ok: true,
      request_id: created.id,
      already_pending: false,
      message: `Password reset request created for ${target.full_name ?? "this user"}.`,
    });
  }

  if (action === "list") {
    const { data: requests, error } = await admin
      .from("password_reset_requests")
      .select("id,user_id,status,requested_at")
      .eq("status", "pending")
      .order("requested_at", { ascending: true });

    if (error) return json({ error: "Could not load reset requests." }, 500);

    const ids = (requests ?? []).map((item) => item.user_id);
    let profiles: Array<Record<string, unknown>> = [];

    if (ids.length) {
      const { data } = await admin
        .from("profiles")
        .select("id,full_name,email,lrn,role,account_status")
        .in("id", ids);
      profiles = data ?? [];
    }

    const byId = new Map(profiles.map((profile) => [profile.id, profile]));
    const orphanRequestIds = (requests ?? [])
      .filter((request) => !byId.has(request.user_id))
      .map((request) => request.id);

    if (orphanRequestIds.length) {
      await admin
        .from("password_reset_requests")
        .update({
          status: "cancelled",
          resolved_at: new Date().toISOString(),
          resolved_by: callerId,
        })
        .in("id", orphanRequestIds);
    }

    const validRequests = (requests ?? []).filter((request) => byId.has(request.user_id));

    return json({
      ok: true,
      requests: validRequests.map((request) => ({
        ...request,
        profile: byId.get(request.user_id) ?? null,
      })),
    });
  }

  if (action !== "reset") return json({ error: "Invalid action." }, 400);

  const requestId = String(body.request_id ?? "");
  if (!requestId) return json({ error: "Reset request is required." }, 400);

  const { data: resetRequest } = await admin
    .from("password_reset_requests")
    .select("id,user_id,status")
    .eq("id", requestId)
    .maybeSingle();

  if (!resetRequest || resetRequest.status !== "pending") {
    return json({ error: "This reset request is no longer pending." }, 400);
  }

  const { data: target } = await admin
    .from("profiles")
    .select("id,account_status")
    .eq("id", resetRequest.user_id)
    .maybeSingle();

  if (!target || target.account_status !== "active") {
    return json({ error: "Only active accounts can be reset." }, 400);
  }

  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

  // Save the required change first so a failed profile write cannot leave a
  // shared temporary password usable without the first-login restriction.
  const { data: preparedProfile, error: profileError } = await admin
    .from("profiles")
    .update({
      must_change_password: true,
      temp_password_expires_at: expiresAt,
      updated_at: new Date().toISOString(),
    })
    .eq("id", resetRequest.user_id)
    .eq("account_status", "active")
    .select("id")
    .maybeSingle();

  if (profileError) {
    return json({ error: "Could not prepare the required password change. The password was not reset." }, 500);
  }
  if (!preparedProfile) {
    return json({ error: "Only active accounts can be reset." }, 400);
  }

  const { error: passwordError } = await admin.auth.admin.updateUserById(resetRequest.user_id, {
    password: TEMPORARY_PASSWORD,
  });

  if (passwordError) {
    return json({ error: "Could not reset the password. The request is still pending." }, 500);
  }

  const { error: resolveError } = await admin
    .from("password_reset_requests")
    .update({
      status: "completed",
      resolved_at: new Date().toISOString(),
      resolved_by: callerId,
    })
    .eq("id", requestId);

  if (resolveError) {
    return json({ error: "Password changed, but the reset request could not be closed." }, 500);
  }

  return json({
    ok: true,
    temporary_password: TEMPORARY_PASSWORD,
    expires_at: expiresAt,
    message: "Password reset. The user must choose a new password on their next sign-in.",
  });
});
