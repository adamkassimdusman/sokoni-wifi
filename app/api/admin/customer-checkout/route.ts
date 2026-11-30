import {admin,rateLimit} from "../../../../lib/auth";
import {startCheckout,reconcileCheckout} from "../../../../lib/payments/customer-checkout";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export const maxDuration=60;
export async function POST(req:Request){
 const form=req.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded")===true;
 const reply=(message:string,s=400)=>{
  if(!form)return Response.json({error:message},{status:s,headers:{"Cache-Control":"no-store"}});
  const safe=message.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
  return new Response('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Checkout status</title><main style="font:16px system-ui;max-width:600px;margin:40px auto;padding:20px"><h1>Checkout status</h1><p>'+safe+'</p><p>Check the existing order before sending another payment.</p><a href="/checkout-pilot">Return to checkout</a></main></html>',{status:s,headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store"}});
 };
 if(!process.env.APP_ORIGIN||req.headers.get("origin")!==process.env.APP_ORIGIN)return reply("Origin rejected",403);
 try{
  const owner=await admin();if(!owner)return reply("Sign in required",401);
  const raw=await req.text();if(raw.length>2500)return reply("Invalid request");
  const f=new URLSearchParams(form?raw:"");
  const b=form?{action:f.get("action"),id:f.get("id"),mac:f.get("mac"),phone:f.get("phone"),packageId:f.get("packageId"),price:Number(f.get("price")),confirmed:f.get("confirmed")==="yes"}:JSON.parse(raw);
  if(b.action==="verify"&&typeof b.id==="string"){
   await rateLimit("checkout-read:"+owner.id,12);
   const status=await reconcileCheckout(b.id);
   if(!form)return Response.json({status},{headers:{"Cache-Control":"no-store"}});
  }else if(b.action==="start"&&typeof b.mac==="string"&&typeof b.phone==="string"&&typeof b.packageId==="string"&&Number.isSafeInteger(b.price)&&b.confirmed===true){
   await rateLimit("checkout-start:"+owner.id,3);
   await startCheckout({mac:b.mac.trim().toUpperCase(),phone:b.phone,packageId:b.packageId,price:b.price,confirmed:true},owner.email);
  }else return reply("Confirm the package, device, and payment authorization");
  return new Response(null,{status:303,headers:{Location:"/checkout-pilot","Cache-Control":"no-store"}});
 }catch(e){
  const m=e instanceof Error?e.message:"";
  const known=/^(Checkout pilot|Confirm the connected|Enter a valid|Callback origin|Payment channel|Connect the router|Verified standalone|Completed router|Existing payment|Device already|Three checkout|Package unavailable|Invalid checkout|Payment not found|Too many)/.test(m);
  return reply(known?m:"Payment outcome unavailable. Check the existing order before retrying.",409);
 }
}
