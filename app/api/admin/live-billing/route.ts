import { admin,rateLimit } from "../../../../lib/auth";
import { rows } from "../../../../lib/db";
import { getLiveStatus,issueLiveAccess,revokeLiveAccess } from "../../../../lib/live-billing";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const reply=(body:object,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
export async function GET() {
  const owner=await admin();
  if (!owner) return reply({error:"Sign in required"},401);
  try {
    const status=await getLiveStatus();
    const packages=await rows("SELECT id,name,minutes,price_minor,download,upload FROM packages WHERE active=true AND price_minor>0 ORDER BY price_minor");
    return reply({...status,packages});
  } catch {return reply({error:"Live billing data unavailable"},503);}
}
export async function POST(req:Request) {
  if (!process.env.APP_ORIGIN||req.headers.get("origin")!==process.env.APP_ORIGIN) return reply({error:"Origin rejected"},403);
  const owner=await admin();
  if (!owner) return reply({error:"Sign in required"},401);
  try {
    await rateLimit("live-billing:"+owner.id,10);
    const raw=await req.text();
    if(raw.length>1200) return reply({error:"Invalid request"},400);
    const b=JSON.parse(raw);
    if(b.action==="revoke"&&typeof b.id==="string") {await revokeLiveAccess(b.id,owner.email);return reply({ok:true});}
    if(b.action!=="issue"||typeof b.mac!=="string"||typeof b.packageId!=="string"||typeof b.test!=="boolean"||b.confirmed!==true||(!b.test&&typeof b.receipt!=="string")) return reply({error:"Invalid grant"},400);
    const id=await issueLiveAccess({mac:b.mac.trim().toUpperCase(),packageId:b.packageId,test:b.test,receipt:typeof b.receipt==="string"?b.receipt.trim().toUpperCase():undefined,confirmed:b.confirmed},owner.email);
    return reply({ok:true,id},201);
  } catch(error) { const msg=error instanceof Error?error.message:"Request failed"; const known=/^(Confirm a valid|Manual paid|Enter the independently|Live router not|Device already|Package unavailable|Receipt already|Invalid grant|Too many)/.test(msg); if(known)return reply({error:msg},400); const code=typeof error==="object"&&error!==null&&"code" in error&&typeof error.code==="string"&&/^[0-9A-Z]{5}$/.test(error.code)?error.code:"UNEXPECTED"; console.error("live-grant failure",code); return reply({error:"Grant could not be processed ("+code+"); check existing records before retrying"},500); }
}
