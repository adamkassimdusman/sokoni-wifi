import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { hash } from "bcryptjs";
const dir = await mkdtemp(join(tmpdir(), "sokoni-auth-"));
const email = "adamkassimdusman@gmail.com",
  old = randomBytes(20).toString("hex"),
  fresh = randomBytes(20).toString("hex");
const base = "http://127.0.0.1:3018";
const env = {
  ...process.env,
  DATABASE_URL: "",
  VERCEL: "",
  DATA_DIR: dir,
  APP_ORIGIN: base,
  ADMIN_BOOTSTRAP_EMAIL: email,
  ADMIN_BOOTSTRAP_HASH: await hash(old, 12),
  LIPA_HARAKA_API_KEY: "not-a-live-key",
};
let server,
  jar = "";
async function start() {
  server = spawn(
    process.execPath,
    [
      "node_modules/next/dist/bin/next",
      "start",
      "--hostname",
      "127.0.0.1",
      "--port",
      "3018",
    ],
    { env, stdio: "ignore" },
  );
  for (let n = 0; n < 100; n++) {
    try {
      const r = await fetch(base + "/api/health");
      if (r.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  throw Error("Server did not become ready");
}
async function stop() {
  const done = new Promise((r) => server.once("exit", r));
  server.kill();
  await done;
}
async function req(path, body, origin = base) {
  const r = await fetch(base + "/api/" + path, {
    method: body ? "POST" : "GET",
    headers: { "content-type": "application/json", origin, cookie: jar },
    body: body ? JSON.stringify(body) : undefined,
  });
  const c = r.headers.get("set-cookie");
  if (c) jar = c.split(";")[0];
  return { status: r.status, data: await r.json() };
}
try {
  await start();
  assert.equal((await req("admin/data")).status, 401);
  assert.equal(
    (await req("login", { email: "admin@sokoni.local", password: old })).status,
    400,
  );
  assert.equal(
    (await req("login", { email, password: "incorrect" })).status,
    400,
  );
  assert.equal(
    (await req("login", { email, password: old }, "https://evil.invalid"))
      .status,
    403,
  );
  assert.equal((await req("login", { email, password: old })).status, 200);
  assert.equal((await req("admin/data")).status, 200);
  assert.equal(
    (await req("admin/payment", { id: "fake", outcome: "paid" })).status,
    403,
  );
  const oldSession = jar;
  assert.equal(
    (
      await req("admin/password", {
        current_password: "wrong",
        new_password: fresh,
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await req("admin/password", {
        current_password: old,
        new_password: fresh,
      })
    ).status,
    200,
  );
  jar = oldSession;
  assert.equal((await req("admin/data")).status, 401);
  assert.equal((await req("login", { email, password: old })).status, 400);
  assert.equal((await req("login", { email, password: fresh })).status, 200);
  assert.equal((await req("logout", {})).status, 200);
  assert.equal((await req("admin/data")).status, 401);
  assert.equal(
    (await req("payments/lipaharaka/callback", { event: "payment.updated" }))
      .status,
    503,
  );
  await stop();
  await start();
  jar = "";
  assert.equal((await req("login", { email, password: fresh })).status, 200);
  assert.equal((await req("login", { email, password: old })).status, 400);
  console.log(
    "PASS: 17 HTTP security assertions including owner restriction, CSRF, password change, revoked sessions, restart persistence, and fail-closed callback.",
  );
} finally {
  if (server?.exitCode === null) await stop();
  await rm(dir, { recursive: true, force: true });
}
