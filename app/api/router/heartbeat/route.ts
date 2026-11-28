import { createHash, timingSafeEqual } from "node:crypto";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Read-only connectivity probe. Never returns credentials or grants access.
export function GET(req: Request) {
  const secret = process.env.ROUTER_AGENT_TOKEN;
  const reply = (body: string, status: number) =>
    new Response(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
  if (!secret || !/^[a-f0-9]{64}$/.test(secret))
    return reply("UNAVAILABLE", 503);
  const provided = req.headers.get("authorization") || "";
  if (provided.length !== 71 || !timingSafeEqual(
    createHash("sha256").update(provided).digest(),
    createHash("sha256").update("Bearer " + secret).digest(),
  )) return reply("UNAUTHORIZED", 401);
  return reply("SOKONI_ROUTER_OK", 200);
}
