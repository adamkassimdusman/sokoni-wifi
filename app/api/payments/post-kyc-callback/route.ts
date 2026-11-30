import {tx} from "../../../../lib/db";
import {hash} from "../../../../lib/service";
import {matchingCallback} from "../../../../lib/payments/payhero-pilot";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function POST(req:Request){
 if(process.env.VERCEL_ENV!=="production")return Response.json({ok:false},{status:503});
 const url=new URL(req.url),id=url.searchParams.get("order")||"",key=url.searchParams.get("key")||"";
 if(!/^SW-KYC-[a-f0-9]{32}$/.test(id)||!/^[a-f0-9]{64}$/.test(key))return Response.json({ok:false},{status:400});
 try{
 const raw=await req.text();if(raw.length>12000)return Response.json({ok:false},{status:400});
 const b=JSON.parse(raw);
 const ok=await tx(async d=>{
  const [o]=(await d.query("SELECT * FROM payhero_post_kyc_test WHERE id=$1 AND callback_hash=$2 FOR UPDATE",[id,hash(key)])).rows;
  if(!o)return false;
  const m=matchingCallback(b,o);
  if(!m||o.checkout_id&&o.checkout_id!==m.checkout||o.callback_checkout&&o.callback_checkout!==m.checkout||o.callback_receipt&&o.callback_receipt!==m.receipt)return false;
  await d.query("UPDATE payhero_post_kyc_test SET callback_checkout=$1,callback_receipt=$2,status=CASE WHEN status='failed' THEN 'review' ELSE status END WHERE id=$3",[m.checkout,m.receipt,id]);
  return true;
 });
 return Response.json({ok},{status:ok?200:400});
 }catch{return Response.json({ok:false},{status:503});}
}
