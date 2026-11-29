import { admin,rateLimit } from "../../../../lib/auth";
import { pilotStatus,startPilot,reconcilePilot } from "../../../../lib/payments/payhero-pilot";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export const maxDuration=60;
const reply=(b:object,s=200)=>Response.json(b,{status:s,headers:{"Cache-Control":"no-store"}});
export async function GET(){const owner=await admin();if(!owner)return reply({error:"Sign in required"},401);try{return reply(await pilotStatus());}catch{return reply({error:"Pilot unavailable"},503);}}
export async function POST(req:Request){
  if(!process.env.APP_ORIGIN||req.headers.get("origin")!==process.env.APP_ORIGIN)return reply({error:"Origin rejected"},403);
  const owner=await admin();if(!owner)return reply({error:"Sign in required"},401);
  try{
    await rateLimit("payhero-pilot:"+owner.id,6);
    const raw=await req.text();if(raw.length>1500)return reply({error:"Invalid request"},400);
    const b=JSON.parse(raw);
    if(b.action==="verify"){const s=await pilotStatus();if(!s.order)return reply({error:"No pilot order"},404);return reply({status:await reconcilePilot(s.order.id)});}
    if(b.action!=="start"||typeof b.mac!=="string"||typeof b.phone!=="string"||typeof b.packageId!=="string"||typeof b.reconciliation!=="string"||b.confirmed!==true)return reply({error:"Explicit payment authorization required"},400);
    return reply(await startPilot({mac:b.mac.trim().toUpperCase(),phone:b.phone,packageId:b.packageId,confirmed:true,reconciliation:b.reconciliation},owner.email));
  }catch(error){const m=error instanceof Error?error.message:"";return reply({error:/^(Pilot collection|Confirm device|Enter a valid|Production callback|Payment channel|Router not|Complete a real|A pilot payment|Device has|Package unavailable|Too many)/.test(m)?m:"Payment could not be confirmed. Check the existing order; do not retry."},409);}
}