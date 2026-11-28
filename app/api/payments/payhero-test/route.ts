import { randomUUID } from "node:crypto";
import { admin, rateLimit } from "../../../../lib/auth";
import { rows, tx } from "../../../../lib/db";
import { audit, phone } from "../../../../lib/service";
import { payheroConfig, checkPayhero, initiatePayhero, verifyPayhero, payheroWallet } from "../../../../lib/payments/payhero";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const reply = (body: object, status = 200) => Response.json(body, { status, headers: {"Cache-Control": "no-store"} });
export async function GET() {
  const owner = await admin();
  if (!owner) return reply({ error: "Sign in required" }, 401);
  try {
    await rateLimit("payhero-test-read:" + owner.id, 12);
    const test = (await rows("SELECT status,created_at,external_reference,provider_reference IS NOT NULL AS has_provider_reference,checkout_id IS NOT NULL AS has_checkout_reference,receipt FROM payhero_owner_test WHERE id=1"))[0] || null;
    const config = payheroConfig();
    const connection = await checkPayhero(config).catch(() => null);
    const wallet = await payheroWallet(config).catch(() => null);
    return reply({ connection, wallet, test, chargingEnabled: process.env.PAYHERO_OWNER_TEST_ENABLED === "1" });
  } catch { return reply({ error: "PayHero connection could not be verified. Check configuration and account." }, 503); }
}
export async function POST(req: Request) {
  if (!process.env.APP_ORIGIN || req.headers.get("origin") !== process.env.APP_ORIGIN) return reply({error:"Origin rejected"},403);
  const owner = await admin();
  if (!owner) return reply({error:"Sign in required"},401);
  try {
    await rateLimit("payhero-test-write:" + owner.id, 6);
    const raw = await req.text();
    if (raw.length > 1024) return reply({error:"Invalid request"},400);
    const body = JSON.parse(raw);
    const config = payheroConfig();
    if (body.action === "start") {
      if (process.env.PAYHERO_OWNER_TEST_ENABLED !== "1") return reply({error:"Live owner test is disabled"},503);
      if (body.confirm !== "I AUTHORIZE KSH 1" || typeof body.phone !== "string" || body.phone.length > 30) return reply({error:"Explicit authorization required"},400);
      const payer = phone(body.phone);
      const connection = await checkPayhero(config);
      if (!connection.channelMatched) return reply({error:"Configured payment channel not verified"},409);
      const external = "SOKONI-TEST-" + randomUUID();
      const inserted = await tx(async d => {
        const r = await d.query("INSERT INTO payhero_owner_test(id,external_reference,phone,amount_minor,status) VALUES(1,$1,$2,100,'initiating') ON CONFLICT(id) DO NOTHING RETURNING id",[external,payer]);
        if (r.rows.length) await audit(d,owner.email,"payhero.test_initiating",{external});
        return r.rows.length > 0;
      });
      if (!inserted) return reply({error:"A test already exists. Reconcile it before any further payment."},409);
      try {
        const payment = await initiatePayhero({phone:payer,reference:external,amountMinor:100},config);
        await rows("UPDATE payhero_owner_test SET provider_reference=$1,checkout_id=$2,status='pending' WHERE id=1 AND status='initiating'",[payment.reference,payment.checkoutId]);
        return reply({status:"pending"});
      } catch {
        await rows("UPDATE payhero_owner_test SET status='unknown' WHERE id=1 AND status='initiating'");
        return reply({error:"Initiation outcome unknown. Do not retry; reconcile in PayHero."},502);
      }
    }
    if (body.action !== "verify") return reply({error:"Unknown action"},400);
    const test = (await rows("SELECT * FROM payhero_owner_test WHERE id=1"))[0];
    if (!test) return reply({error:"No test exists"},404);
    if (test.status === "provider_confirmed" || test.status === "failed") return reply({status:test.status,receipt:test.receipt});
    if (!test.provider_reference || !test.checkout_id) return reply({error:"Missing provider reference. Reconcile manually; do not retry."},409);
    const verified = await verifyPayhero({reference:test.provider_reference,checkoutId:test.checkout_id},config);
    return await tx(async d => {
      const locked = (await d.query("SELECT status,receipt FROM payhero_owner_test WHERE id=1 FOR UPDATE")).rows[0];
      if (locked.status === "provider_confirmed" || locked.status === "failed") return reply({status:locked.status,receipt:locked.receipt});
      const receipt = "receipt" in verified ? verified.receipt : null;
      await d.query("UPDATE payhero_owner_test SET status=$1,receipt=$2,last_checked=now() WHERE id=1",[verified.status,receipt]);
      await audit(d,owner.email,"payhero.test_status",{status:verified.status});
      return reply({status:verified.status,receipt});
    });
  } catch { return reply({error:"Request could not be verified. Do not repeat an ambiguous payment."},400); }
}
