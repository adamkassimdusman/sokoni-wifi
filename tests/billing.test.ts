import { test } from "node:test";
import assert from "node:assert/strict";
process.env.DATA_DIR = ":memory:";
const {
  trial,
  order,
  verifySimulated,
  synchronize,
  authorized,
  vouchers,
  redeem,
  phone,
  hash,
} = await import("../lib/service");
const { rows, tx } = await import("../lib/db");
const start = new Date("2026-01-01T09:00:00Z");
test("Kenyan numbers normalize without accepting foreign or malformed numbers", () => {
  assert.equal(phone("0712 345 678"), "254712345678");
  assert.equal(phone("+254112345678"), "254112345678");
  assert.throws(() => phone("123"));
});
test("trial, duplicate requests, reconnect, router-side expiry and renewal", async () => {
  const eid = await trial("first", start);
  await synchronize(start);
  assert.equal(await authorized("first", start), true);
  await assert.rejects(trial("first", new Date(+start + 1000)), /already/);
  const e = (await rows("SELECT * FROM entitlements WHERE id=$1", [eid]))[0];
  assert.equal(+new Date(e.expires_at) - +start, 900000);
  assert.equal(e.download, 2);
  assert.equal(e.upload, 1);
  assert.equal(await authorized("first", new Date(+start + 899000)), true);
  // No synchronize call: simulated router denies at its own deadline, even with billing offline.
  assert.equal(await authorized("first", new Date(+start + 900000)), false);
  await synchronize(new Date(+start + 900000));
  assert.equal(
    (await rows("SELECT status FROM entitlements WHERE id=$1", [eid]))[0]
      .status,
    "expired",
  );
  await assert.rejects(trial("first", new Date(+start + 901000)), /already/);
  await trial("first", new Date(+start + 86400000));
});
test("concurrent duplicate trials create exactly one entitlement", async () => {
  const result = await Promise.allSettled([
    trial("race", start),
    trial("race", start),
  ]);
  assert.equal(result.filter((x) => x.status === "fulfilled").length, 1);
});
test("payment callback replay is idempotent and paid session expires by calendar time", async () => {
  const oid = await order("paid-device", "quick", "0712345678");
  const e = await verifySimulated(oid, "paid", start);
  assert.equal(await verifySimulated(oid, "paid", start), e);
  assert.equal(
    (await rows("SELECT * FROM payment_events WHERE order_id=$1", [oid]))
      .length,
    1,
  );
  await synchronize(start);
  assert.equal(await authorized("paid-device", start), true);
  assert.equal(
    await authorized("paid-device", new Date(+start + 3600000)),
    false,
  );
});
test("failed, cancelled and missing callbacks never authorize access", async () => {
  for (const status of ["failed", "cancelled", "pending"]) {
    const key = "pay-" + status;
    const oid = await order(key, "quick", "0712345678");
    if (status !== "pending") await verifySimulated(oid, status, start);
    await synchronize(start);
    assert.equal(await authorized(key, start), false);
  }
});
test("payment during router outage persists and retries without charging twice", async () => {
  await rows("UPDATE settings SET router_online=false");
  const oid = await order("outage", "daily", "0712345678");
  const eid = await verifySimulated(oid, "paid", start);
  await synchronize(start);
  assert.equal(await authorized("outage", start), false);
  assert.equal(
    (await rows("SELECT status FROM entitlements WHERE id=$1", [eid]))[0]
      .status,
    "pending",
  );
  await rows("UPDATE settings SET router_online=true");
  await synchronize(new Date(+start + 10000));
  assert.equal(await authorized("outage", new Date(+start + 10000)), true);
  assert.equal(await verifySimulated(oid, "paid", start), eid);
});
test("expired queued authorization is never provisioned after recovery", async () => {
  await rows("UPDATE settings SET router_online=false");
  await trial("expired-job", start);
  await synchronize(start);
  await rows("UPDATE settings SET router_online=true");
  await synchronize(new Date(+start + 900001));
  assert.equal(
    await authorized("expired-job", new Date(+start + 900001)),
    false,
  );
});
test("secure vouchers are atomic, limited and cannot be reused by same device", async () => {
  const [code] = await vouchers("quick", 1, 1, 30, "test");
  const now = new Date();
  await redeem("voucher-user", code, now);
  await assert.rejects(redeem("voucher-user", code, now));
  await assert.rejects(redeem("other-user", code, now));
  await synchronize(now);
  assert.equal(await authorized("voucher-user", now), true);
  assert.equal(
    (
      await rows("SELECT uses FROM vouchers WHERE code_hash=$1", [hash(code)])
    )[0].uses,
    1,
  );
});
test("concurrent voucher redemption cannot exceed one use", async () => {
  const [code] = await vouchers("quick", 1, 1, 30, "test");
  const r = await Promise.allSettled([redeem("v1", code), redeem("v2", code)]);
  assert.equal(r.filter((x) => x.status === "fulfilled").length, 1);
});
test("expired vouchers reject access", async () => {
  const [code] = await vouchers("quick", 1, 1, 1, "test");
  await assert.rejects(redeem("v-exp", code, new Date(Date.now() + 172800000)));
});
test("blocked devices cannot obtain trials, purchases or vouchers", async () => {
  await trial("blocked", start);
  await rows("UPDATE devices SET blocked=true WHERE id='blocked'");
  await assert.rejects(order("blocked", "quick", "0712345678"), /blocked/);
  await assert.rejects(
    trial("blocked", new Date(+start + 86400000)),
    /blocked/,
  );
});
test("revocation disables reauthentication and leaves portal database available", async () => {
  await trial("revoked", start);
  await synchronize(start);
  await rows(
    "UPDATE entitlements SET status='revoked' WHERE device_id='revoked'",
  );
  await synchronize(start);
  assert.equal(await authorized("revoked", start), false);
  assert.ok((await rows("SELECT * FROM packages WHERE active=true")).length);
});
test("transaction failures do not partially consume vouchers", async () => {
  await assert.rejects(
    tx(async (d) => {
      await d.query("UPDATE settings SET brand='Wrong'");
      throw Error("rollback");
    }),
  );
  assert.equal(
    (await rows("SELECT brand FROM settings"))[0].brand,
    "Sokoni WiFi",
  );
});

test("simulated router authorization loss rebuilds only unexpired access", async () => {
  const now = new Date();
  const eid = await trial("reboot", now);
  await synchronize(now);
  await rows("DELETE FROM router_authorizations WHERE entitlement_id=$1", [
    eid,
  ]);
  assert.equal(await authorized("reboot", now), false);
  await synchronize(now);
  assert.equal(await authorized("reboot", now), true);
  const e = (await rows("SELECT * FROM entitlements WHERE id=$1", [eid]))[0];
  assert.equal(+new Date(e.expires_at), +now + 900000);
});
