import { acceptPilotCallback } from "../../../../lib/payments/payhero-pilot";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export const maxDuration=60;
export async function POST(req:Request){
  const url=new URL(req.url),id=url.searchParams.get("order")||"",key=url.searchParams.get("key")||"";
  if(!/^SW-[a-f0-9]{32}$/.test(id)||!/^[a-f0-9]{64}$/.test(key)||Number(req.headers.get("content-length")||0)>8192)return new Response("Invalid",{status:400});
  try{const body=await req.text();if(body.length>8192)return new Response("Invalid",{status:400});const matched=await acceptPilotCallback(id,key,JSON.parse(body));return new Response(matched?"Accepted":"Not matched",{status:matched?200:400});}catch{return new Response("Reconciliation pending",{status:503});}
}