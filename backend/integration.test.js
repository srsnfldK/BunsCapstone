const test = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const fs = require("node:fs");
const vm = require("node:vm");

test("protected PantrySync routes with isolated Firebase and SQL", async t => {
  const statements = [];
  let quantity = 8;
  const connection = {
    beginTransaction() {},
    commit() { statements.push("commit"); },
    rollback() { statements.push("rollback"); },
    release() {},
    async execute(sql, params) {
      statements.push(sql.trim());
      if (sql.includes("FOR UPDATE")) return [[{ inventory_id: 1, quantity, unit: "kg" }]];
      if (sql.includes("UPDATE ingredient")) quantity = params[0];
      if (sql.includes("reorder_level")) {
        assert.deepEqual(params, [7]);
        return [[{ name: "Flour", quantity, unit: "kg", reorder_level: 3 }]];
      }
      if (sql.includes("FROM users")) return [[{ user_id: 2 }]];
      return [[]];
    }
  };
  const db = { query: async () => [[]], getConnection: async () => connection };
  require.cache[require.resolve("./db")] = { exports: db };
  require.cache[require.resolve("./firebaseAdmin")] = { exports: {} };
  const auth = {
    async verifyIdToken(token, checkRevoked) {
      assert.equal(checkRevoked, true);
      if (token.includes("/")) throw Object.assign(new Error(), { code: token });
      return token === "employee" ? {} : { role: token };
    },
    listUsers: async () => ({ users: [] })
  };
  require.cache[require.resolve("firebase-admin/auth")] = { exports: { getAuth: () => auth } };
  const server = require("./server").listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  const request = (path, token, body) => fetch(
    "http://127.0.0.1:" + server.address().port + "/api/" + path,
    {
      method: body ? "PUT" : "GET",
      headers: { "Content-Type": "application/json", ...(token && { Authorization: "Bearer " + token }) },
      body: JSON.stringify(body)
    }
  );

  for (const [token, status] of [
    [null, 401], ["auth/id-token-expired", 401], ["auth/id-token-revoked", 401],
    ["auth/argument-error", 401], ["auth/user-disabled", 403],
    ["app/invalid-credential", 503], ["auth/insufficient-permission", 503], ["employee", 200]
  ]) {
    const response = await request("ingredients", token);
    assert.equal(response.status, status, token);
    assert.equal((await response.json()).code === "TOKEN_EXPIRED", token === "auth/id-token-expired");
  }
  assert.equal((await request("recipes", "employee")).status, 200);
  assert.equal((await request("admin/users", "employee")).status, 403);
  assert.equal((await request("admin/users", "admin")).status, 200);

  for (const [value, delta, action] of [[3, -5, "INSERT INTO"], [9, 6, "UPDATE"]]) {
    statements.length = 0;
    const result = await request("ingredients/7/stock", "employee", { quantity: value });
    assert.equal(result.status, 200);
    assert.equal((await result.json()).quantity_change, delta);
    assert.ok(statements.some(sql => sql.startsWith(action + " notification")));
    assert.ok(statements.some(sql => sql.startsWith("INSERT INTO inventory_transaction")));
    assert.equal(statements.at(-1), "commit");
  }
});

test("only retry explicit expiry, once, preserving the request", async () => {
  const source = fs.readFileSync(require.resolve("../frontend/app.js"), "utf8");
  const helper = source.slice(source.indexOf("async function authenticatedFetch"), source.indexOf("async function loadIngredients"));
  for (const code of ["TOKEN_EXPIRED", "OTHER"]) {
    const flags = [];
    const user = { getIdToken(refresh) { flags.push(refresh); return String(refresh); } };
    const send = vm.runInNewContext(helper + "\nauthenticatedFetch", {
      fetch(url, options) {
        assert.equal(options.body, "{}");
        assert.equal(options.headers.Authorization, "Bearer " + flags.at(-1));
        return Response.json({ code }, { status: 401 });
      }
    });
    await send(user, "/api/ingredients", { method: "POST", body: "{}" });
    assert.deepEqual(flags, code === "TOKEN_EXPIRED" ? [false, true] : [false]);
  }
});
