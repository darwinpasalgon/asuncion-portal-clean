import { NextRequest, NextResponse } from "next/server";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "@/lib/supabase-config";

function reply(data: unknown, status = 200) {
  return NextResponse.json(data, {status, headers: {"Cache-Control":"private, no-store"}});
}

export async function POST(request: NextRequest) {
  if (request.headers.get("origin") !== new URL(request.url).origin ||
      !request.headers.get("content-type")?.startsWith("application/json")) {
    return reply({error:"Invalid request origin."},403);
  }
  const payload = await request.json().catch(() => null);
  if (!payload || !["submit","track","list","update"].includes(payload.action) ||
      JSON.stringify(payload).length > 8192) return reply({error:"Invalid request."},400);
  const staff = ["list","update"].includes(payload.action);
  const token = request.cookies.get("anhs-access-token")?.value;
  if (staff && !token) return reply({denied:true},403);
  const headers = new Headers({apikey:SUPABASE_PUBLISHABLE_KEY, "Content-Type":"application/json"});
  if (staff) headers.set("Authorization","Bearer " + token);
  const response = await fetch(SUPABASE_URL + "/rest/v1/rpc/anhs_document_request", {
    method:"POST",headers,body:JSON.stringify({payload}),cache:"no-store"
  }).catch(() => null);
  if (response?.status === 401 || response?.status === 403) return reply({denied:true},403);
  if (!response?.ok) return reply({error:"Request service unavailable. Please try again."},503);
  const result = await response.json();
  if (result.denied) return reply({denied:true},403);
  return reply(result,result.error ? 400 : 200);
}
