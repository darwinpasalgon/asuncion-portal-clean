const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { stripTypeScriptTypes } = require("node:module");

function handler(name, client) {
  const source = fs.readFileSync(path.join(__dirname, "../supabase/functions", name, "index.ts"), "utf8");
  let callback;
  vm.runInNewContext(stripTypeScriptTypes(source.replace(/^import .*;\r?$/gm, "")), {
    Request, Response, crypto,
    createClient: () => client,
    Deno: { env: { get: () => "configured" }, serve: value => { callback = value; } },
  });
  return callback;
}
function request(body, token = "test-session") {
  return new Request("https://school.test/reset", { method: "POST", headers: {
    "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}),
  }, body: JSON.stringify(body) });
}
function fixture() {
  const client = {
    caller: "admin", passwordError: null, profileError: null, resolveError: null,
    events: [], passwordUpdates: [],
    profiles: [
      { id: "admin", role: "administrator", admin_role: "super_administrator", account_status: "active" },
      { id: "teacher", full_name: "Sample Teacher", role: "teacher", account_status: "active", must_change_password: false },
      { id: "student", full_name: "Sample Student", role: "student", account_status: "active", must_change_password: false },
      { id: "staff", full_name: "Sample Personnel", role: "staff_administrator", account_status: "active", must_change_password: false },
    ],
    requests: [{ id: "pending", user_id: "teacher", status: "pending", requested_at: "2026-12-01T00:00:00Z" }],
    permissions: [],
    from(table) {
      const filters = [];
      let patch, inserted;
      const execute = () => {
        if (table === "profiles" && patch && client.profileError) return { data: null, error: client.profileError };
        if (table === "password_reset_requests" && patch && client.resolveError) return { data: null, error: client.resolveError };
        if (table === "profiles" && patch && client.deactivateDuringPreparation) client.profiles.find(p => p.id === "teacher").account_status = "suspended";
        const all = table === "profiles" ? client.profiles : table === "password_reset_requests" ? client.requests : table === "administrator_permissions" ? client.permissions : null;
        if (!all) throw Error("Unexpected table " + table);
        if (inserted) all.push({ id: "created-request", status: "pending", ...inserted });
        const rows = all.filter(row => filters.every(fn => fn(row)));
        if (patch) { client.events.push(table); rows.forEach(row => Object.assign(row, patch)); }
        return { data: rows, error: null };
      };
      const builder = {
        select() { return this; }, limit() { return this; }, order() { return this; },
        eq(key, value) { filters.push(row => row[key] === value); return this; },
        in(key, values) { filters.push(row => values.includes(row[key])); return this; },
        update(value) { patch = value; return this; },
        insert(value) { inserted = value; return this; },
        async maybeSingle() { const result = execute(); return { ...result, data: result.data?.[0] ?? null }; },
        single() { return this.maybeSingle(); },
        then(resolve, reject) { return Promise.resolve(execute()).then(resolve, reject); },
      };
      return builder;
    },
  };
  client.auth = {
    getUser: async () => ({ data: { user: client.caller ? { id: client.caller } : null }, error: null }),
    admin: { updateUserById: async (id, payload) => {
      client.events.push("password");
      client.passwordUpdates.push({ id, payload });
      return { error: client.passwordError };
    } },
  };
  return client;
}
const reset = (client, body = { action: "reset", request_id: "pending" }, token) =>
  handler("password-reset-admin", client)(request(body, token));

test("admin resets issue Asuncion123 to teachers, non-teaching personnel and students", async () => {
  for (const target of ["teacher", "staff", "student"]) {
    const client = fixture(); client.requests[0].user_id = target;
    const before = Date.now();
    const response = await reset(client);
    const result = await response.json();
    assert.equal(response.status, 200); assert.equal(result.temporary_password, "Asuncion123");
    assert.equal(client.passwordUpdates.length, 1);
    assert.equal(client.passwordUpdates[0].id, target);
    assert.equal(client.passwordUpdates[0].payload.password, result.temporary_password);
    assert.deepEqual(client.events, ["profiles", "password", "password_reset_requests"]);
    const profile = client.profiles.find(p => p.id === target);
    assert.equal(profile.must_change_password, true);
    assert.equal(profile.temp_password_expires_at, result.expires_at);
    assert.ok(Date.parse(result.expires_at) >= before + 86400000);
    assert.ok(Date.parse(result.expires_at) <= Date.now() + 86400000);
    assert.equal(client.requests[0].status, "completed");
    assert.equal(client.requests[0].resolved_by, "admin");
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    assert.equal(response.headers.get("vary"), "Authorization");
    assert.ok(client.profiles.filter(p => p.id !== target).every(p => !p.must_change_password));
  }
});

test("unsigned and invalid sessions cannot reset passwords or receive the default", async () => {
  for (const unsigned of [true, false]) {
    const client = fixture(); if (!unsigned) client.caller = "";
    const response = await reset(client, undefined, unsigned ? "" : "invalid");
    assert.equal(response.status, 401);
    assert.equal(client.events.length, 0);
    assert.ok(!(await response.text()).includes("Asuncion123"));
  }
});

test("teachers, students, inactive administrators and staff without reset permission remain denied", async () => {
  for (const caller of ["teacher", "student", "staff", "admin"]) {
    const client = fixture(); client.caller = caller;
    if (caller === "admin") client.profiles[0].account_status = "suspended";
    const response = await reset(client);
    assert.equal(response.status, 403);
    assert.equal(client.events.length, 0);
    assert.ok(!(await response.text()).includes("Asuncion123"));
  }
});

test("a delegated administrator with explicit reset permission can issue the default", async () => {
  const client = fixture(); client.caller = "staff";
  client.permissions.push({ administrator_id: "staff", permission: "password_resets.manage" });
  assert.equal((await reset(client)).status, 200);
  assert.equal(client.requests[0].resolved_by, "staff");
});

test("missing, completed and cancelled requests cannot change an account", async () => {
  for (const status of ["missing", "completed", "cancelled"]) {
    const client = fixture();
    if (status === "missing") client.requests = []; else client.requests[0].status = status;
    const response = await reset(client);
    assert.equal(response.status, 400); assert.equal(client.events.length, 0);
  }
});

test("only active targets can receive a temporary password", async () => {
  for (const status of ["pending", "suspended"]) {
    const client = fixture(); client.profiles.find(p => p.id === "teacher").account_status = status;
    assert.equal((await reset(client)).status, 400);
    assert.equal(client.events.length, 0);
  }
});

test("a caller cannot override the password or the request's target account", async () => {
  const client = fixture();
  const response = await reset(client, { action: "reset", request_id: "pending", user_id: "student", password: "InjectedPassword!" });
  assert.equal(response.status, 200);
  assert.equal(client.passwordUpdates[0].id, "teacher");
  assert.equal(client.passwordUpdates[0].payload.password, "Asuncion123");
});

test("failure to save the required-change flag prevents changing the password", async () => {
  const client = fixture(); client.profileError = { message: "Profile write unavailable" };
  const response = await reset(client);
  assert.equal(response.status, 500);
  assert.match((await response.json()).error, /password was not reset/);
  assert.equal(client.passwordUpdates.length, 0);
  assert.equal(client.requests[0].status, "pending");
});

test("an account deactivated while preparing the reset does not receive the password", async () => {
  const client = fixture(); client.deactivateDuringPreparation = true;
  assert.equal((await reset(client)).status, 400);
  assert.equal(client.passwordUpdates.length, 0);
  assert.equal(client.requests[0].status, "pending");
});

test("Auth failure keeps the reset pending and never exposes a successful temporary credential", async () => {
  const client = fixture(); client.passwordError = { message: "Auth unavailable" };
  const response = await reset(client);
  assert.equal(response.status, 500);
  assert.equal(client.requests[0].status, "pending");
  assert.ok(!(await response.text()).includes("Asuncion123"));
});

test("request-resolution failure does not report success or discard the required password change", async () => {
  const client = fixture(); client.resolveError = { message: "Audit write unavailable" };
  const response = await reset(client);
  assert.equal(response.status, 500);
  assert.equal(client.profiles.find(p => p.id === "teacher").must_change_password, true);
  assert.equal(client.requests[0].status, "pending");
  assert.ok(!(await response.text()).includes("Asuncion123"));
});

test("request creation and listing do not reset accounts or reveal a password", async () => {
  for (const body of [{ action: "request", user_id: "teacher" }, { action: "list" }]) {
    const client = fixture(); const response = await reset(client, body);
    assert.equal(response.status, 200);
    assert.equal(client.events.length, 0);
    assert.ok(!(await response.text()).includes("Asuncion123"));
  }
});

test("after a reset, the default cannot be kept as the user's chosen password", async () => {
  const client = fixture(); assert.equal((await reset(client)).status, 200);
  client.caller = "teacher"; const change = handler("password-change-complete", client);
  const oldCount = client.passwordUpdates.length;
  assert.equal((await change(request({ new_password: "Asuncion123" }))).status, 400);
  assert.equal(client.passwordUpdates.length, oldCount);
  assert.equal(client.profiles.find(p => p.id === "teacher").must_change_password, true);
  assert.equal((await change(request({ new_password: "PrivateSamplePassword!" }))).status, 200);
  const profile = client.profiles.find(p => p.id === "teacher");
  assert.equal(profile.must_change_password, false); assert.equal(profile.temp_password_expires_at, null);
});

test("an expired reset still requires another administrator reset before a password change", async () => {
  const client = fixture(); client.caller = "teacher";
  Object.assign(client.profiles.find(p => p.id === "teacher"), { must_change_password: true, temp_password_expires_at: "2026-01-01T00:00:00Z" });
  const response = await handler("password-change-complete", client)(request({ new_password: "PrivateSamplePassword!" }));
  assert.equal(response.status, 400); assert.equal(client.passwordUpdates.length, 0);
  assert.match((await response.json()).error, /expired/);
});

test("the web proxy preserves the returned temporary password and prevents caching", async () => {
  const source = fs.readFileSync(path.join(__dirname, "../app/api/admin/password-resets/route.ts"), "utf8").replace(/^import .*;\r?$/gm, "");
  const code = stripTypeScriptTypes(source, { mode: "transform" }).replace(/^export /gm, "");
  const scope = { Request, Response, NextResponse: { json: (body, init) => Response.json(body, init) },
    SUPABASE_URL: "https://school.test", SUPABASE_PUBLISHABLE_KEY: "public-test-key",
    hasAdminPermission: async () => true,
    fetch: async (url, init) => {
      assert.equal(url, "https://school.test/functions/v1/password-reset-admin");
      assert.equal(init.cache, "no-store"); assert.equal(init.headers.Authorization, "Bearer signed-in");
      const body = JSON.parse(init.body);
      assert.equal(body.action, "reset"); assert.equal(body.request_id, "pending");
      return Response.json({ ok: true, temporary_password: "Asuncion123" });
    },
  };
  vm.runInNewContext(code + "\nthis.postHandler = POST;", scope);
  const req = request({ requestId: "pending" });
  req.cookies = { get: () => ({ value: "signed-in" }) };
  const response = await scope.postHandler(req);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.equal(response.headers.get("vary"), "Cookie");
  assert.equal((await response.json()).temporary_password, "Asuncion123");
});
