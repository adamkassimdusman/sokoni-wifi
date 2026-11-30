import {randomBytes} from "node:crypto";
import {admin,rateLimit} from "../../../../lib/auth";
import {rows,tx} from "../../../../lib/db";
import {audit,hash,phone} from "../../../../lib/service";
import {payheroConfig,checkPayhero,payheroWallet,initiatePayhero,verifyPayhero,payheroDiagnostic} from "../../../../lib/payments/payhero";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export const maxDuration=60;
const reply=(b:object,s=200)=>Response.json(b,{status:s,headers:{"Cache-Control":"no-store"}});
const enabled=()=>process.env.VERCEL_ENV==="production"&&process.env.PAYHERO_PILOT_ENABLED==="1";
export async function GET(){
 const owner=await admin();if(!owner)return reply({error:"Sign in required"},401);
 try{
 const [order]=await rows("SELECT id,status,amount_minor,receipt,diagnostic,created_at,last_checked,provider_reference IS NOT NULL AS provider_reference_recorded,callback_receipt IS NOT NULL AS callback_recorded FROM payhero_post_kyc_test ORDER BY slot DESC LIMIT 1");
 return reply({enabled:enabled(),order:order||null});
 }catch{return reply({error:"Payment test unavailable"},503);}
}
export async function POST(req:Request){
 const form=req.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded")===true;
 const reply=(b:{error?:string;status?:string},s=200)=>{
  console.info("post-kyc-submit-result",s,b.status||"blocked");
  if(!form)return Response.json(b,{status:s,headers:{"Cache-Control":"no-store"}});
  const message=b.error||("Payment status: "+(b.status||"unknown"));
  const escaped=message.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
  return new Response('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Payment test result</title></head><body style="font:16px system-ui;color:#182d2b;background:#f6f8f7;margin:0"><main style="max-width:620px;margin:40px auto;padding:24px"><h1>Payment test result</h1><p role="status">'+escaped+'</p><p>Check the existing record before sending any further payment. Do not reload this submission.</p><a href="/post-kyc-test">Return to payment test and check status</a></main></body></html>',{status:s,headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store"}});
 };
 console.info("post-kyc-submit-received",form?"form":"json");
 if(!process.env.APP_ORIGIN||req.headers.get("origin")!==process.env.APP_ORIGIN)return reply({error:"Origin rejected"},403);
 const owner=await admin();if(!owner)return reply({error:"Sign in required"},401);
 try{
 await rateLimit("post-kyc-test:"+owner.id,6);
 const raw=await req.text();if(raw.length>(form?8000:1500))return reply({error:"Invalid request"},400);
 const fields=new URLSearchParams(form?raw:"");
 const b=form?{action:fields.get("action"),phone:fields.get("phone"),reconciliation:fields.get("reconciliation"),previousReference:fields.get("previousReference"),confirmed:fields.get("confirmed")==="yes"}:JSON.parse(raw);
 if(b.action==="verify"){
  const [o]=await rows("SELECT * FROM payhero_post_kyc_test ORDER BY slot DESC LIMIT 1");
  if(!o)return reply({error:"No test exists"},404);
  if(o.status==="verified")return reply({status:o.status});
  if(!o.provider_reference||!o.checkout_id)return reply({error:"No provider reference. Reconcile in PayHero; do not retry."},409);
  let v:Awaited<ReturnType<typeof verifyPayhero>>;
  try{v=await verifyPayhero({reference:o.provider_reference,checkoutId:o.checkout_id},payheroConfig());}catch(e){
   await rows("UPDATE payhero_post_kyc_test SET diagnostic=$1,last_checked=now() WHERE id=$2 AND status<>'verified'",[payheroDiagnostic(e),o.id]);
   return reply({error:"Provider verification unavailable; do not retry payment."},409);
  }
  return await tx(async d=>{
   const [p]=(await d.query("SELECT * FROM payhero_post_kyc_test WHERE id=$1 FOR UPDATE",[o.id])).rows;
   if(p.status==="verified")return reply({status:p.status});
   if(v.status==="pending")return reply({status:p.status});
   if(v.status==="failed"){
    const status=p.callback_receipt?"review":"failed";
    await d.query("UPDATE payhero_post_kyc_test SET status=$1,last_checked=now() WHERE id=$2",[status,p.id]);
    return reply({status});
   }
   if(!("receipt" in v)||!v.receipt||p.callback_checkout!==p.checkout_id||p.callback_receipt!==v.receipt){
    await d.query("UPDATE payhero_post_kyc_test SET status='review',diagnostic='CALLBACK_OR_RECEIPT_MISSING_OR_MISMATCHED',last_checked=now() WHERE id=$1",[p.id]);
    return reply({status:"review"});
   }
   const duplicate=(await d.query("SELECT receipt FROM live_access WHERE receipt=$1 UNION ALL SELECT receipt FROM orders WHERE receipt=$1 UNION ALL SELECT receipt FROM payhero_owner_test WHERE receipt=$1 UNION ALL SELECT receipt FROM payhero_live_pilot WHERE receipt=$1",[v.receipt])).rows.length;
   if(duplicate){await d.query("UPDATE payhero_post_kyc_test SET status='review',diagnostic='DUPLICATE_RECEIPT',last_checked=now() WHERE id=$1",[p.id]);return reply({status:"review"});}
   await d.query("UPDATE payhero_post_kyc_test SET status='verified',receipt=$1,diagnostic=NULL,last_checked=now() WHERE id=$2",[v.receipt,p.id]);
   await audit(d,owner.email,"payhero.post_kyc_verified",{id:p.id});
   return reply({status:"verified"});
  });
 }
 if(!["start","retry"].includes(b.action)||!enabled()||b.confirmed!==true||typeof b.phone!=="string"||typeof b.reconciliation!=="string"||b.reconciliation.trim().length<20||b.reconciliation.length>500)return reply({error:"Confirm the previous payment outcomes and authorize one KSh 10 test."},400);
 let payer:string;try{payer=phone(b.phone);}catch{return reply({error:"Enter a valid Kenyan M-Pesa number"},400);}
 const origin=process.env.APP_ORIGIN;if(!origin||!/^https:\/\/[a-z0-9.-]+$/.test(origin))return reply({error:"Callback origin unavailable"},503);
 const config=payheroConfig();
 const [connection,wallet]=await Promise.all([checkPayhero(config),payheroWallet(config)]);
 if(!connection.channelMatched||wallet.balance<=0)return reply({error:"Payment channel or service wallet unavailable"},409);
 const retry=b.action==="retry";
 const cleanFailure=(p:any)=>p.status==="failed"&&!p.callback_receipt&&!p.receipt&&!!p.provider_reference&&!!p.checkout_id;
 if(retry){
  const previous=await rows("SELECT * FROM payhero_post_kyc_test ORDER BY slot");
  const prior=previous[previous.length-1];
  if(!prior||prior.id!==b.previousReference||previous.some(p=>!cleanFailure(p)))return reply({error:"Every previous test must be resolved as failed without a successful callback or receipt. Verify the latest payment first."},409);
  if(Date.now()-new Date(prior.created_at).getTime()<300000)return reply({error:"Wait at least five minutes after the previous request before a new test."},429);
  if(previous.filter(p=>Date.now()-new Date(p.created_at).getTime()<3600000).length>=3){
   const used=await rows("SELECT id FROM audit WHERE action='payhero.post_kyc_hourly_override' LIMIT 1");
   if(used.length)return reply({error:"Temporary extra attempt already used. Hourly limit restored; check with PayHero before trying again."},429);
  }
  const verified=await verifyPayhero({reference:prior.provider_reference,checkoutId:prior.checkout_id},config);
  if(verified.status!=="failed")return reply({error:"PayHero no longer reports failure. Reconcile the previous payment first."},409);
 }
 const id="SW-KYC-"+randomBytes(16).toString("hex"),key=randomBytes(32).toString("hex");
 const inserted=await tx(async d=>{
  await d.query("SELECT id FROM settings WHERE id=1 FOR UPDATE");
  const existing=(await d.query("SELECT * FROM payhero_post_kyc_test ORDER BY slot FOR UPDATE")).rows;
  const prior=existing[existing.length-1];
  let override=false;
  if(retry){
   if(!prior||prior.id!==b.previousReference||existing.some(p=>!cleanFailure(p))||Date.now()-new Date(prior.created_at).getTime()<300000)return false;
   if(existing.filter(p=>Date.now()-new Date(p.created_at).getTime()<3600000).length>=3){
    const used=(await d.query("SELECT id FROM audit WHERE action='payhero.post_kyc_hourly_override' LIMIT 1")).rows;
    if(used.length)return false;
    override=true;
   }
  }else if(existing.length)return false;
  const slot=prior?Number(prior.slot)+1:1;
  const r=await d.query("INSERT INTO payhero_post_kyc_test(slot,id,phone,amount_minor,callback_hash,status) VALUES($4,$1,$2,1000,$3,'initiating') ON CONFLICT(slot) DO NOTHING RETURNING slot",[id,payer,hash(key),slot]);
  if(r.rows.length){
   await audit(d,owner.email,"payhero.post_kyc_authorized",{id,prior_payment_reconciliation:b.reconciliation.trim()});
   if(override)await audit(d,owner.email,"payhero.post_kyc_hourly_override",{id});
  }
  return !!r.rows.length;
 });
 if(!inserted)return reply({error:"Test already exists. Verify it instead of retrying."},409);
 try{
  const payment=await initiatePayhero({phone:payer,reference:id,amountMinor:1000,callbackUrl:origin+"/api/payments/post-kyc-callback?order="+id+"&key="+key},config);
  await rows("UPDATE payhero_post_kyc_test SET provider_reference=$1,checkout_id=$2,status='pending' WHERE id=$3 AND status='initiating'",[payment.reference,payment.checkoutId,id]);
  return reply({status:"pending"});
 }catch(e){
  await rows("UPDATE payhero_post_kyc_test SET status='unknown',diagnostic=$1 WHERE id=$2 AND status='initiating'",[payheroDiagnostic(e),id]);
  return reply({status:"unknown"});
 }
 }catch{return reply({error:"Payment outcome could not be confirmed. Check the existing record before any further action."},409);}
}
