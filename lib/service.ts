import { randomUUID, randomBytes, createHash } from "node:crypto";
import { DB, tx, rows } from "./db";
function requireLocalSimulation() {
  if (process.env.VERCEL || process.env.NODE_ENV === "production") throw Error("Simulation is disabled on hosted or production installations.");
}
export const hash = (s: string) => createHash("sha256").update(s).digest("hex");
export const id = () => randomUUID();
export function phone(s: string) {
  const n = s.replace(/[\s+-]/g, "").replace(/^0/, "254");
  if (!/^254[17]\d{8}$/.test(n))
    throw Error("Enter a valid Kenyan mobile number");
  return n;
}
export async function audit(
  d: DB,
  actor: string,
  action: string,
  details: any = {},
) {
  await d.query(
    "INSERT INTO audit(id,actor,action,details) VALUES($1,$2,$3,$4)",
    [id(), actor, action, JSON.stringify(details)],
  );
}
async function device(d: DB, key: string) {
  await d.query("INSERT INTO devices(id) VALUES($1) ON CONFLICT DO NOTHING", [
    key,
  ]);
  const r = (
    await d.query("SELECT * FROM devices WHERE id=$1 FOR UPDATE", [key])
  ).rows[0];
  if (r.blocked) throw Error("This device is blocked. Contact support.");
}
async function grant(d: DB, key: string, p: any, kind: string, now: Date) {
  const eid = id();
  await d.query(
    "INSERT INTO entitlements(id,device_id,package_id,kind,starts_at,expires_at,status,download,upload) VALUES($1,$2,$3,$4,$5,$6,'pending',$7,$8)",
    [
      eid,
      key,
      p.id,
      kind,
      now,
      new Date(+now + p.minutes * 60000),
      p.download,
      p.upload,
    ],
  );
  await d.query("INSERT INTO jobs(id,entitlement_id) VALUES($1,$2)", [
    id(),
    eid,
  ]);
  return eid;
}
export async function trial(key: string, now = new Date()) {
  requireLocalSimulation();
  return tx(async (d) => {
    await device(d, key);
    const s = (await d.query("SELECT * FROM settings")).rows[0];
    const old = (
      await d.query("SELECT * FROM trials WHERE device_id=$1", [key])
    ).rows[0];
    if (old && +new Date(old.last_started) + s.renewal_hours * 3600000 > +now)
      throw Error(
        "Your trial has already been used. Choose a package or return after the renewal interval.",
      );
    const p = (
      await d.query("SELECT * FROM packages WHERE id='trial' AND active=true")
    ).rows[0];
    if (!p) throw Error("Trials are unavailable");
    p.minutes = s.trial_minutes;
    await d.query(
      "INSERT INTO trials(device_id,last_started) VALUES($1,$2) ON CONFLICT(device_id) DO UPDATE SET last_started=$2",
      [key, now],
    );
    return grant(d, key, p, "trial", now);
  });
}
export async function order(key: string, pid: string, mobile: string) {
  requireLocalSimulation();
  const normalized = phone(mobile);
  return tx(async (d) => {
    await device(d, key);
    const p = (
      await d.query(
        "SELECT * FROM packages WHERE id=$1 AND active=true AND price_minor>0",
        [pid],
      )
    ).rows[0];
    if (!p) throw Error("Package unavailable");
    const oid = id();
    await d.query(
      "INSERT INTO orders(id,device_id,package_id,amount_minor,phone,checkout_id) VALUES($1,$2,$3,$4,$5,$6)",
      [oid, key, pid, p.price_minor, normalized, "SIM-" + oid],
    );
    return oid;
  });
}
// This provider is intentionally local-only. A browser callback cannot mark an order paid.
export async function verifySimulated(
  oid: string,
  outcome: string,
  now = new Date(),
) {
  requireLocalSimulation();
  return tx(async (d) => {
    const o = (
      await d.query("SELECT * FROM orders WHERE id=$1 FOR UPDATE", [oid])
    ).rows[0];
    if (!o) throw Error("Order not found");
    if (o.status !== "pending") return o.entitlement_id;
    await d.query(
      "INSERT INTO payment_events(id,order_id,result) VALUES($1,$2,$3)",
      [id(), oid, outcome],
    );
    if (outcome !== "paid") {
      await d.query("UPDATE orders SET status=$2 WHERE id=$1", [oid, outcome]);
      return null;
    }
    await device(d, o.device_id);
    const p = (
      await d.query("SELECT * FROM packages WHERE id=$1", [o.package_id])
    ).rows[0];
    const eid = await grant(d, o.device_id, p, "paid", now);
    await d.query(
      "UPDATE orders SET status='paid',receipt=$2,entitlement_id=$3 WHERE id=$1",
      [oid, "SIM" + randomBytes(7).toString("hex").toUpperCase(), eid],
    );
    return eid;
  });
}
export async function synchronize(now = new Date()) {
  requireLocalSimulation();
  return tx(async (d) => {
    await d.query(
      "UPDATE entitlements SET status='expired' WHERE expires_at<=$1 AND status IN ('active','pending')",
      [now],
    );
    // Router simulation checks its own persistent deadline on every authorization; server downtime cannot extend it.
    await d.query(
      "UPDATE router_authorizations SET disabled=true WHERE expires_at<=$1 OR entitlement_id IN (SELECT id FROM entitlements WHERE status IN ('expired','revoked'))",
      [now],
    );
    await d.query(
      "UPDATE jobs SET status='pending' WHERE status='done' AND entitlement_id IN (SELECT e.id FROM entitlements e LEFT JOIN router_authorizations r ON r.entitlement_id=e.id WHERE e.status='active' AND r.entitlement_id IS NULL)",
    );
    const s = (await d.query("SELECT * FROM settings")).rows[0];
    const jobs = (
      await d.query(
        "SELECT j.id AS job_id,e.* FROM jobs j JOIN entitlements e ON e.id=j.entitlement_id WHERE j.status='pending' FOR UPDATE OF j",
      )
    ).rows;
    for (const e of jobs) {
      if (["expired", "revoked"].includes(e.status)) {
        await d.query("UPDATE jobs SET status='cancelled' WHERE id=$1", [
          e.job_id,
        ]);
        continue;
      }
      if (!s.router_online) {
        await d.query(
          "UPDATE jobs SET attempts=attempts+1,last_error='Simulated router offline',updated_at=$2 WHERE id=$1",
          [e.job_id, now],
        );
        continue;
      }
      await d.query(
        "INSERT INTO router_authorizations(entitlement_id,device_id,expires_at,download,upload) VALUES($1,$2,$3,$4,$5) ON CONFLICT(entitlement_id) DO UPDATE SET expires_at=$3,download=$4,upload=$5,disabled=false",
        [e.id, e.device_id, e.expires_at, e.download, e.upload],
      );
      await d.query("UPDATE entitlements SET status='active' WHERE id=$1", [
        e.id,
      ]);
      await d.query(
        "UPDATE jobs SET status='done',last_error=null,updated_at=$2 WHERE id=$1",
        [e.job_id, now],
      );
    }
  });
}
export async function authorized(key: string, now = new Date()) {
  return (
    (
      await rows(
        "SELECT * FROM router_authorizations WHERE device_id=$1 AND disabled=false AND expires_at>$2",
        [key, now],
      )
    ).length > 0
  );
}
export async function vouchers(
  pid: string,
  count: number,
  uses: number,
  days: number,
  actor: string,
) {
  return tx(async (d) => {
    const codes = [];
    for (let i = 0; i < count; i++) {
      const code = randomBytes(9).toString("hex").toUpperCase();
      await d.query(
        "INSERT INTO vouchers(code_hash,label,package_id,max_uses,expires_at) VALUES($1,$2,$3,$4,$5)",
        [
          hash(code),
          code.slice(-6),
          pid,
          uses,
          new Date(Date.now() + days * 86400000),
        ],
      );
      codes.push(code);
    }
    await audit(d, actor, "vouchers.generated", { count, pid });
    return codes;
  });
}
export async function redeem(key: string, code: string, now = new Date()) {
  requireLocalSimulation();
  return tx(async (d) => {
    await device(d, key);
    const h = hash(code.trim().toUpperCase());
    const v = (
      await d.query("SELECT * FROM vouchers WHERE code_hash=$1 FOR UPDATE", [h])
    ).rows[0];
    if (!v || v.uses >= v.max_uses || +new Date(v.expires_at) <= +now)
      throw Error("Voucher is invalid, expired or used");
    if (
      (
        await d.query(
          "SELECT 1 FROM redemptions WHERE code_hash=$1 AND device_id=$2",
          [h, key],
        )
      ).rows.length
    )
      throw Error("Voucher already redeemed on this device");
    const p = (
      await d.query("SELECT * FROM packages WHERE id=$1", [v.package_id])
    ).rows[0];
    const eid = await grant(d, key, p, "voucher", now);
    await d.query("UPDATE vouchers SET uses=uses+1 WHERE code_hash=$1", [h]);
    await d.query(
      "INSERT INTO redemptions(code_hash,device_id,entitlement_id) VALUES($1,$2,$3)",
      [h, key, eid],
    );
    return eid;
  });
}
