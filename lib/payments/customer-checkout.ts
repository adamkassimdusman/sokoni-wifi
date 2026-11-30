import {randomBytes} from "node:crypto";
import {rows,tx} from "../db";
import {audit,hash,phone} from "../service";
import {liveTokenReady,validMac} from "../live-billing";
import {matchingCallback} from "./payhero-pilot";
import {checkPayhero,initiatePayhero,payheroConfig,payheroDiagnostic,payheroWallet,verifyPayhero} from "./payhero";

export const checkoutEnabled=()=>process.env.VERCEL_ENV==="production"&&process.env.PAYHERO_PILOT_ENABLED==="1";
export async function checkoutView(){
 const [router]=await rows("SELECT seen_at FROM live_router_state WHERE id=1");
 const [tested]=await rows("SELECT id FROM payhero_post_kyc_test WHERE status='verified' AND receipt IS NOT NULL LIMIT 1");
 const [hardware]=await rows("SELECT id FROM live_access WHERE source='hardware_test' AND first_seen IS NOT NULL AND expires_at<=now() AND revoked_at IS NULL LIMIT 1");
 const packages=await rows("SELECT id,name,minutes,price_minor,download,upload FROM packages WHERE active=true AND price_minor>0 AND price_minor%100=0 AND minutes<=44640 AND download BETWEEN 1 AND 1000 AND upload BETWEEN 1 AND 1000 ORDER BY price_minor");
 const orders=await rows("SELECT c.id,c.mac,c.package_name,c.amount_minor,c.status,c.receipt,c.diagnostic,c.grant_id,c.created_at,c.verified_at,c.last_checked,c.provider_reference IS NOT NULL AS provider_recorded,c.callback_receipt IS NOT NULL AS callback_recorded,g.expires_at,g.first_seen,g.last_seen,g.revoked_at,g.last_offer FROM payhero_checkout c LEFT JOIN live_access g ON g.id=c.grant_id ORDER BY c.created_at DESC LIMIT 50");
 return {enabled:checkoutEnabled(),routerOnline:!!router&&Date.now()-new Date(router.seen_at).getTime()<90000,paired:await liveTokenReady(),paymentTest:!!tested,hardwareTest:!!hardware,packages,orders};
}
export async function startCheckout(input:{mac:string;phone:string;packageId:string;price:number;confirmed:boolean},actor:string){
 if(!checkoutEnabled()||!await liveTokenReady())throw Error("Checkout pilot is locked");
 if(!input.confirmed||!validMac(input.mac))throw Error("Confirm the connected device and payment authorization");
 const payer=phone(input.phone);
 const origin=process.env.APP_ORIGIN;
 if(!origin||!/^https:\/\/[a-z0-9.-]+$/.test(origin))throw Error("Callback origin unavailable");
 const config=payheroConfig();
 const [connection,wallet]=await Promise.all([checkPayhero(config),payheroWallet(config)]);
 if(!connection.channelMatched||wallet.balance<=0)throw Error("Payment channel or service wallet unavailable");
 const id="SW-CHECKOUT-"+randomBytes(16).toString("hex"),key=randomBytes(32).toString("hex");
 const pkg=await tx(async d=>{
  await d.query("SELECT id FROM settings WHERE id=1 FOR UPDATE");
  const [router]=(await d.query("SELECT seen_at FROM live_router_state WHERE id=1")).rows;
  if(!router||Date.now()-new Date(router.seen_at).getTime()>=90000)throw Error("Connect the router before taking a payment");
  if(!(await d.query("SELECT id FROM payhero_post_kyc_test WHERE status='verified' AND receipt IS NOT NULL LIMIT 1")).rows.length)throw Error("Verified standalone payment test required");
  if(!(await d.query("SELECT id FROM live_access WHERE source='hardware_test' AND first_seen IS NOT NULL AND expires_at<=now() AND revoked_at IS NULL LIMIT 1")).rows.length)throw Error("Completed router test required");
  if((await d.query("SELECT id FROM payhero_checkout WHERE status IN ('initiating','pending','unknown','review','verified') LIMIT 1")).rows.length)throw Error("Existing payment needs resolution before another request");
  if((await d.query("SELECT id FROM live_access WHERE mac=$1 AND expires_at>now() AND revoked_at IS NULL LIMIT 1",[input.mac])).rows.length)throw Error("Device already has access");
  const [count]=(await d.query("SELECT count(*)::int AS n FROM payhero_checkout WHERE created_at>now()-interval '1 hour'")).rows;
  if(count.n>=3)throw Error("Three checkout requests in the last hour; check PayHero");
  const [p]=(await d.query("SELECT * FROM packages WHERE id=$1 AND active=true AND price_minor>0 AND price_minor%100=0 AND minutes<=44640 AND download BETWEEN 1 AND 1000 AND upload BETWEEN 1 AND 1000",[input.packageId])).rows;
  if(!p||p.price_minor!==input.price)throw Error("Package unavailable or price changed; reload the page");
  await d.query("INSERT INTO payhero_checkout(id,mac,phone,package_id,package_name,amount_minor,minutes,download,upload,callback_hash,status) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'initiating')",[id,input.mac,payer,p.id,p.name,p.price_minor,p.minutes,p.download,p.upload,hash(key)]);
  await audit(d,actor,"checkout.authorized",{id,legacy_payments_reconciled:true});
  return p;
 });
 try{
  const p=await initiatePayhero({phone:payer,reference:id,amountMinor:pkg.price_minor,callbackUrl:origin+"/api/payments/checkout-callback?order="+id+"&key="+key},config);
  await rows("UPDATE payhero_checkout SET provider_reference=$2,checkout_id=$3,status='pending' WHERE id=$1 AND status='initiating'",[id,p.reference,p.checkoutId]);
 }catch(e){await rows("UPDATE payhero_checkout SET status='unknown',diagnostic=$2 WHERE id=$1 AND status='initiating'",[id,payheroDiagnostic(e)]);}
 return id;
}
export async function reconcileCheckout(id:string){
 if(!/^SW-CHECKOUT-[a-f0-9]{32}$/.test(id))throw Error("Invalid checkout reference");
 const [order]=await rows("SELECT * FROM payhero_checkout WHERE id=$1",[id]);
 if(!order)throw Error("Payment not found");
 if(["paid","verified"].includes(order.status)||!order.provider_reference||!order.checkout_id)return order.status;
 // Prevent overlapping browser and callback status lookups.
 const claimed=await rows("UPDATE payhero_checkout SET last_checked=now() WHERE id=$1 AND status NOT IN ('paid','verified') AND (last_checked IS NULL OR last_checked<now()-interval '15 seconds') RETURNING id",[id]);
 if(!claimed.length)return order.status;
 let result:Awaited<ReturnType<typeof verifyPayhero>>;
 try{result=await verifyPayhero({reference:order.provider_reference,checkoutId:order.checkout_id},payheroConfig());}
 catch(e){await rows("UPDATE payhero_checkout SET diagnostic=$2 WHERE id=$1 AND status NOT IN ('paid','verified')",[id,payheroDiagnostic(e)]);return order.status;}
 return tx(async d=>{
  await d.query("SELECT id FROM settings WHERE id=1 FOR UPDATE");
  const [o]=(await d.query("SELECT * FROM payhero_checkout WHERE id=$1 FOR UPDATE",[id])).rows;
  if(["paid","verified"].includes(o.status))return o.status;
  if(result.status==="pending"){if(o.status==="failed")await d.query("UPDATE payhero_checkout SET status='review',diagnostic='PROVIDER_STATUS_CHANGED' WHERE id=$1",[id]);return o.status==="failed"?"review":o.status;}
  if(result.status==="failed"){
   const status=o.callback_receipt?"review":"failed";
   await d.query("UPDATE payhero_checkout SET status=$2,diagnostic=$3 WHERE id=$1",[id,status,o.callback_receipt?"CALLBACK_STATUS_CONFLICT":"PROVIDER_REPORTED_FAILED"]);return status;
  }
  if(!("receipt" in result)||!result.receipt||o.callback_checkout!==o.checkout_id||o.callback_receipt!==result.receipt){
   await d.query("UPDATE payhero_checkout SET status='review',diagnostic='CALLBACK_OR_RECEIPT_MISSING_OR_MISMATCHED' WHERE id=$1",[id]);return "review";
  }
  const duplicate=(await d.query("SELECT receipt FROM live_access WHERE receipt=$1 UNION ALL SELECT receipt FROM orders WHERE receipt=$1 UNION ALL SELECT receipt FROM payhero_owner_test WHERE receipt=$1 UNION ALL SELECT receipt FROM payhero_live_pilot WHERE receipt=$1 UNION ALL SELECT receipt FROM payhero_post_kyc_test WHERE receipt=$1 UNION ALL SELECT receipt FROM payhero_checkout WHERE receipt=$1 AND id<>$2",[result.receipt,id])).rows.length;
  if(duplicate){await d.query("UPDATE payhero_checkout SET status='review',diagnostic='DUPLICATE_RECEIPT' WHERE id=$1",[id]);return "review";}
  await d.query("UPDATE payhero_checkout SET status='verified',receipt=$2,verified_at=now(),diagnostic=NULL WHERE id=$1",[id,result.receipt]);
  await audit(d,"payhero","checkout.verified",{id});
  return "verified";
 });
}
export async function acceptCheckoutCallback(id:string,key:string,body:unknown){
 if(!/^SW-CHECKOUT-[a-f0-9]{32}$/.test(id)||!/^[a-f0-9]{64}$/.test(key))return false;
 const ok=await tx(async d=>{
  const [o]=(await d.query("SELECT * FROM payhero_checkout WHERE id=$1 AND callback_hash=$2 FOR UPDATE",[id,hash(key)])).rows;
  if(!o)return false;
  const m=matchingCallback(body,o);
  if(!m||o.checkout_id&&o.checkout_id!==m.checkout||o.callback_checkout&&o.callback_checkout!==m.checkout||o.callback_receipt&&o.callback_receipt!==m.receipt)return false;
  await d.query("UPDATE payhero_checkout SET callback_checkout=$2,callback_receipt=$3,status=CASE WHEN status='failed' THEN 'review' ELSE status END WHERE id=$1",[id,m.checkout,m.receipt]);
  return true;
 });
 if(ok)await reconcileCheckout(id);
 return ok;
}
