import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
const base = process.env.TEST_ORIGIN || "http://127.0.0.1:3001";
const credential = readFileSync("LOCAL_ACCESS.txt", "utf8").match(
  /password \(save securely\): (.+)/,
)?.[1];
if (!credential)
  throw Error(
    "Generated local credentials required for this local-only smoke test",
  );
const admin = {},
  customer = {};
async function request(path, body, jar = customer, origin = base) {
  const r = await fetch(base + "/api/" + path, {
    method: body ? "POST" : "GET",
    headers: {
      ...(body ? { "Content-Type": "application/json", Origin: origin } : {}),
      Cookie: Object.entries(jar)
        .map(([k, v]) => k + "=" + v)
        .join("; "),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  for (const c of r.headers.getSetCookie()) {
    const [k, v] = c.split(";")[0].split("=");
    jar[k] = v;
  }
  return { status: r.status, data: await r.json() };
}
assert.equal((await request("admin/data")).status, 401);
assert.equal(
  (await request("admin/payment", { id: "fake", outcome: "paid" })).status,
  401,
);
assert.equal(
  (
    await request(
      "trial",
      { accepted: true },
      customer,
      "https://example.invalid",
    )
  ).status,
  403,
);
assert.equal((await request("logout")).status, 405);
assert.equal(
  (
    await request(
      "login",
      { email: "admin@sokoni.local", password: credential },
      admin,
    )
  ).status,
  200,
);
assert.equal((await request("portal")).status, 200);
assert.equal((await request("trial", { accepted: true })).status, 200);
assert.equal((await request("trial", { accepted: true })).status, 400);
let portal = (await request("portal")).data;
assert.equal(portal.sessions.filter((s) => s.status === "active").length, 1);
const expiry = portal.sessions[0].expires_at;
assert.equal((await request("portal")).data.sessions[0].expires_at, expiry);
const order = (
  await request("orders", { package_id: "quick", phone: "0712345678" })
).data;
assert.ok(order.id);
assert.equal(
  (await request("admin/payment", { id: order.id, outcome: "paid" }, admin))
    .status,
  200,
);
assert.equal(
  (await request("admin/payment", { id: order.id, outcome: "paid" }, admin))
    .status,
  200,
);
portal = (await request("portal")).data;
assert.equal(portal.orders[0].status, "paid");
assert.ok(portal.orders[0].receipt.startsWith("SIM"));
assert.equal(portal.sessions.filter((s) => s.kind === "paid").length, 1);
const data = (await request("admin/data", undefined, admin)).data;
assert.ok(data.orders.length);
writeFileSync(
  ".data/http-smoke-state.json",
  JSON.stringify({ customer, paidOrder: order.id, expiry }),
  { mode: 0o600 },
);
assert.equal((await request("logout", {}, admin)).status, 200);
assert.equal((await request("admin/data", undefined, admin)).status, 401);
console.log(
  "PASS: 16 HTTP assertions — unauthorized access, forged payment, CSRF, method safety, login/logout, trial/reconnect, duplicate trial, purchase, duplicate payment and portal recovery.",
);
