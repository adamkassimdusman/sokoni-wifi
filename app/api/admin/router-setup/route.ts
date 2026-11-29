import {admin,rateLimit} from "../../../../lib/auth";
import {pairRouter} from "../../../../lib/live-billing";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const reply=(b:object,s=200)=>Response.json(b,{status:s,headers:{"Cache-Control":"no-store"}});
export async function POST(req:Request){
  if(process.env.VERCEL_ENV!=="production"||!process.env.APP_ORIGIN||req.headers.get("origin")!==process.env.APP_ORIGIN)return reply({error:"Origin or environment rejected"},403);
  const owner=await admin();if(!owner)return reply({error:"Sign in required"},401);
  try{
    await rateLimit("router-pair:"+owner.id,3);
    const raw=await req.text();if(raw.length>200)return reply({error:"Invalid request"},400);
    const b=JSON.parse(raw);
    if(b.confirmed!==true||typeof b.tokenHash!=="string")return reply({error:"Explicit pairing confirmation required"},400);
    await pairRouter(b.tokenHash,owner.email);
    return reply({ok:true});
  }catch(e){return reply({error:e instanceof Error&&/^(Existing environment|Existing active|Unresolved payment|Too many)/.test(e.message)?e.message:"Pairing failed; no installer was issued"},409);}
}