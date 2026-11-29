import { randomBytes } from "node:crypto";
import { rows, tx } from "../db";
import { audit, hash, phone } from "../service";
import { liveTokenReady, validMac } from "../live-billing";
import { checkPayhero, initiatePayhero, payheroConfig, payheroDiagnostic, payheroWallet, verifyPayhero } from "./payhero";

export const pilotEnabled=async()=>process.env.VERCEL_ENV==="production" && process.env.PAYHERO_PILOT_ENABLED==="1" && await liveTokenReady();
const publicColumns="id,mac,package_id,package_name,amount_minor,minutes,status,receipt,grant_id,diagnostic,created_at,last_checked,provider_reference IS NOT NULL AS provider_reference_recorded,callback_receipt IS NOT NULL AS callback_recorded";
export async function pilotStatus() {
  const [order]=await rows("SELECT "+publicColumns+" FROM payhero_live_pilot WHERE slot=1");
  const [router]=await rows("SELECT seen_at FROM live_router_state WHERE id=1");
  const [tested]=await rows("SELECT id FROM live_access WHERE source='hardware_test' AND COALESCE(first_seen,last_seen) IS NOT NULL AND expires_at<=now() AND revoked_at IS NULL LIMIT 1");
  const packages=await rows("SELECT id,name,minutes,price_minor FROM packages WHERE active=true AND price_minor>0 AND price_minor%100=0 AND minutes<=44640 ORDER BY price_minor");
  return {order:order||null,configured:await liveTokenReady(),enabled:await pilotEnabled(),routerOnline:!!router&&Date.now()-new Date(router.seen_at).getTime()<90000,hardwareTestRecorded:!!tested,packages};
}
export async function startPilot(input:{mac:string;phone:string;packageId:string;confirmed:boolean;reconciliation:string},actor:string) {
  if (!(await pilotEnabled())) throw Error("Pilot collection is disabled");
  if (!input.confirmed||!validMac(input.mac)||input.reconciliation.trim().length<20||input.reconciliation.length>300) throw Error("Confirm device, price and resolution of both previous tests");
  const payer=phone(input.phone);
  const config=payheroConfig();
  const origin=process.env.APP_ORIGIN;
  if (!origin||!/^https:\/\/[a-z0-9.-]+$/.test(origin)) throw Error("Production callback origin is unavailable");
  const [connection,wallet]=await Promise.all([checkPayhero(config),payheroWallet(config)]);
  if (!connection.channelMatched||wallet.balance<=0) throw Error("Payment channel or service wallet unavailable");
  const id="SW-"+randomBytes(16).toString("hex");
  const secret=randomBytes(32).toString("hex");
  const order=await tx(async d=>{
    await d.query("SELECT id FROM settings WHERE id=1 FOR UPDATE");
    const [router]=(await d.query("SELECT seen_at FROM live_router_state WHERE id=1")).rows;
    if (!router||Date.now()-new Date(router.seen_at).getTime()>=90000) throw Error("Router not reporting");
    const [test]=(await d.query("SELECT id FROM live_access WHERE source='hardware_test' AND COALESCE(first_seen,last_seen) IS NOT NULL AND expires_at<=now() AND revoked_at IS NULL LIMIT 1")).rows;
    if (!test) throw Error("Complete a real two-minute hardware test first");
    if ((await d.query("SELECT id FROM payhero_live_pilot WHERE slot=1")).rows.length) throw Error("A pilot payment already exists; do not retry");
    if ((await d.query("SELECT id FROM live_access WHERE mac=$1 AND revoked_at IS NULL AND expires_at>now()",[input.mac])).rows.length) throw Error("Device has existing access");
    const [pkg]=(await d.query("SELECT * FROM packages WHERE id=$1 AND active=true AND price_minor>0 AND price_minor%100=0 AND minutes<=44640 AND download BETWEEN 1 AND 1000 AND upload BETWEEN 1 AND 1000",[input.packageId])).rows;
    if (!pkg) throw Error("Package unavailable");
    await d.query("INSERT INTO payhero_live_pilot(id,slot,mac,phone,package_id,package_name,amount_minor,minutes,download,upload,callback_hash,status) VALUES($1,1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'initiating')",[id,input.mac,payer,pkg.id,pkg.name,pkg.price_minor,pkg.minutes,pkg.download,pkg.upload,hash(secret)]);
    await audit(d,actor,"payhero.pilot_authorized",{id,prior_attempts_reconciliation:input.reconciliation.trim()});
    return pkg;
  });
  try {
    const p=await initiatePayhero({phone:payer,reference:id,amountMinor:order.price_minor,callbackUrl:origin+"/api/payments/payhero-pilot-callback?order="+id+"&key="+secret},config);
    await rows("UPDATE payhero_live_pilot SET provider_reference=$2,checkout_id=$3,status='pending' WHERE id=$1 AND status='initiating'",[id,p.reference,p.checkoutId]);
  } catch(error) {
    await rows("UPDATE payhero_live_pilot SET status='unknown',diagnostic=$2 WHERE id=$1 AND status='initiating'",[id,payheroDiagnostic(error)]);
    return {status:"unknown"};
  }
  return {status:"pending"};
}
export function matchingCallback(body:unknown,order:{id:string;phone:string;amount_minor:number}) {
  if (!body||typeof body!=="object") return null;
  const b=body as any, r=b.response;
  if (!r||b.status!==true||r.ResultCode!==0||r.Status!=="Success"||r.ExternalReference!==order.id||typeof r.Amount!=="number"||r.Amount*100!==order.amount_minor||typeof r.Phone!=="string"||typeof r.CheckoutRequestID!=="string"||r.CheckoutRequestID.length<1||r.CheckoutRequestID.length>200||typeof r.MpesaReceiptNumber!=="string"||!/^[A-Z0-9]{8,20}$/.test(r.MpesaReceiptNumber)) return null;
  try {if(phone(r.Phone)!==order.phone)return null;}catch{return null;}
  return {checkout:r.CheckoutRequestID as string,receipt:r.MpesaReceiptNumber as string};
}
export async function acceptPilotCallback(id:string,key:string,body:unknown) {
  if(!/^SW-[a-f0-9]{32}$/.test(id)||!/^[a-f0-9]{64}$/.test(key))return false;
  const accepted=await tx(async d=>{
    const [order]=(await d.query("SELECT * FROM payhero_live_pilot WHERE id=$1 AND callback_hash=$2 FOR UPDATE",[id,hash(key)])).rows;
    if (!order) return false;
    const matched=matchingCallback(body,order);
    if (!matched) return false;
    if (order.checkout_id&&order.checkout_id!==matched.checkout) return false;
    if ((order.callback_receipt&&order.callback_receipt!==matched.receipt)||(order.callback_checkout&&order.callback_checkout!==matched.checkout)) return false;
    await d.query("UPDATE payhero_live_pilot SET callback_checkout=$2,callback_receipt=$3 WHERE id=$1",[id,matched.checkout,matched.receipt]);
    return true;
  });
  if(accepted) await reconcilePilot(id);
  return accepted;
}
export async function reconcilePilot(id:string) {
  const [order]=await rows("SELECT * FROM payhero_live_pilot WHERE id=$1",[id]);
  if(!order)throw Error("Pilot payment not found");
  if(order.status==="paid"||order.status==="failed")return order.status;
  if(!order.provider_reference||!order.checkout_id)return order.status;
  // Only an authenticated lookup for the original provider-issued reference can establish settlement.
  let verified:Awaited<ReturnType<typeof verifyPayhero>>;
  try{verified=await verifyPayhero({reference:order.provider_reference,checkoutId:order.checkout_id},payheroConfig());}catch(error){
    await rows("UPDATE payhero_live_pilot SET diagnostic=$2,last_checked=now() WHERE id=$1 AND status NOT IN ('paid','failed')",[id,payheroDiagnostic(error)]);
    return order.status;
  }
  return tx(async d=>{
    await d.query("SELECT id FROM settings WHERE id=1 FOR UPDATE");
    const [locked]=(await d.query("SELECT * FROM payhero_live_pilot WHERE id=$1 FOR UPDATE",[id])).rows;
    if(locked.status==="paid"||locked.status==="failed")return locked.status;
    if(verified.status==="pending"){await d.query("UPDATE payhero_live_pilot SET last_checked=now() WHERE id=$1",[id]);return locked.status;}
    if(verified.status==="failed"){
      const state=locked.callback_receipt?"review":"failed";
      await d.query("UPDATE payhero_live_pilot SET status=$2,last_checked=now() WHERE id=$1",[id,state]);return state;
    }
    // Callback provides the amount, payer, checkout ID and receipt. Cross-check receipt with
    // authenticated status. A browser assertion or callback by itself never creates access.
    if(!("receipt" in verified)||!verified.receipt||locked.callback_checkout!==locked.checkout_id||locked.callback_receipt!==verified.receipt) {
      await d.query("UPDATE payhero_live_pilot SET status='review',diagnostic='SETTLEMENT_DETAILS_MISSING_OR_MISMATCHED',last_checked=now() WHERE id=$1",[id]);return "review";
    }
    const duplicate=(await d.query("SELECT receipt FROM live_access WHERE receipt=$1 UNION ALL SELECT receipt FROM orders WHERE receipt=$1 UNION ALL SELECT receipt FROM payhero_owner_test WHERE receipt=$1",[verified.receipt])).rows.length;
    const busy=(await d.query("SELECT id FROM live_access WHERE mac=$1 AND revoked_at IS NULL AND expires_at>now()",[locked.mac])).rows.length;
    if(duplicate||busy){await d.query("UPDATE payhero_live_pilot SET status='review',diagnostic=$2,last_checked=now() WHERE id=$1",[id,duplicate?"DUPLICATE_RECEIPT":"DEVICE_ALREADY_HAS_ACCESS"]);return "review";}
    const grant=randomBytes(8).toString("hex");
    await d.query("INSERT INTO live_access(id,mac,package_id,package_name,amount_minor,receipt,source,minutes,download,upload,expires_at,actor) VALUES($1,$2,$3,$4,$5,$6,'payhero_verified',$7,$8,$9,now()+make_interval(mins => $7::integer),'payhero')",[grant,locked.mac,locked.package_id,locked.package_name,locked.amount_minor,verified.receipt,locked.minutes,locked.download,locked.upload]);
    await d.query("UPDATE payhero_live_pilot SET status='paid',receipt=$2,grant_id=$3,diagnostic=NULL,last_checked=now() WHERE id=$1",[id,verified.receipt,grant]);
    await audit(d,"payhero","payhero.pilot_verified",{id,grant});
    return "paid";
  });
}
