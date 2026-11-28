import { randomBytes } from "node:crypto";
import { admin } from "../../../../lib/auth";
import { tx } from "../../../../lib/db";
import { audit } from "../../../../lib/service";
import { routerAuthorized, validTestDevice, testPayload } from "../../../../lib/router-test";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const reply = (body: string, status = 200) => new Response(body, {
  status, headers: { "Cache-Control": "no-store", "Content-Type": "text/plain; charset=utf-8" }
});

export async function POST(req: Request) {
  if (process.env.ROUTER_TEST_ENABLED !== "1") return reply("DISABLED", 503);
  try {
    // A router can claim only one short-lived test job. Never executes arbitrary commands.
    if (req.headers.has("authorization")) {
      if (!routerAuthorized(req.headers.get("authorization"), process.env.ROUTER_AGENT_TOKEN)) return reply("UNAUTHORIZED", 401);
      return await tx(async d => {
        const row = (await d.query(
          "UPDATE router_test_job SET claimed_at=now() WHERE id=1 AND claimed_at IS NULL AND claim_until>now() RETURNING job_id,ip,mac"
        )).rows[0];
        if (!row) return reply("NO_JOB");
        await audit(d, "router-test", "router.test_claimed", { job: row.job_id });
        return reply(testPayload(row));
      });
    }
    if (!process.env.APP_ORIGIN || req.headers.get("origin") !== process.env.APP_ORIGIN) return reply("FORBIDDEN", 403);
    const owner = await admin();
    if (!owner || owner.role !== "owner") return reply("UNAUTHORIZED", 401);
    if (Number(req.headers.get("content-length") || "0") > 1024) return reply("INVALID", 400);
    const raw = await req.text();
    if (raw.length > 1024) return reply("INVALID", 400);
    const input = JSON.parse(raw);
    if (!input || input.confirmTest !== true || !validTestDevice(input.ip, input.mac)) return reply("INVALID", 400);
    return await tx(async d => {
      const jobId = randomBytes(8).toString("hex");
      const row = (await d.query(
        "INSERT INTO router_test_job(id,job_id,ip,mac,claim_until,cooldown_until) VALUES(1,$1,$2,$3,now()+interval '60 seconds',now()+interval '5 minutes') ON CONFLICT(id) DO UPDATE SET job_id=EXCLUDED.job_id,ip=EXCLUDED.ip,mac=EXCLUDED.mac,created_at=now(),claim_until=EXCLUDED.claim_until,cooldown_until=EXCLUDED.cooldown_until,claimed_at=NULL WHERE router_test_job.cooldown_until<=now() RETURNING job_id",
        [jobId, input.ip, input.mac]
      )).rows[0];
      if (!row) return reply("COOLDOWN", 429);
      await audit(d, owner.email, "router.test_queued", { job: jobId });
      return reply("QUEUED|" + jobId, 201);
    });
  } catch {
    return reply("TEST_ERROR", 400);
  }
}
