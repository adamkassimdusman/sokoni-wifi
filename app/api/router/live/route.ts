import { liveRouterAuthorized, pollLiveRouter } from "../../../../lib/live-billing";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const reply=(body:string,status=200)=>new Response(body,{status,headers:{"Content-Type":"text/plain; charset=utf-8","Cache-Control":"no-store"}});
export async function POST(req:Request) {
  if (!liveRouterAuthorized(req.headers.get("authorization"))) return reply("UNAUTHORIZED",401);
  if (Number(req.headers.get("content-length")||0)>2500) return reply("INVALID",400);
  try { return reply(await pollLiveRouter(await req.text())); } catch { return reply("UNAVAILABLE",503); }
}
