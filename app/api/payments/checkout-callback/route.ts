import {acceptCheckoutCallback} from "../../../../lib/payments/customer-checkout";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export const maxDuration=60;
export async function POST(req:Request){
 if(process.env.VERCEL_ENV!=="production")return Response.json({ok:false},{status:503});
 const u=new URL(req.url);
 try{
 const raw=await req.text();if(raw.length>12000)return Response.json({ok:false},{status:400});
 const ok=await acceptCheckoutCallback(u.searchParams.get("order")||"",u.searchParams.get("key")||"",JSON.parse(raw));
 return Response.json({ok},{status:ok?200:400});
 }catch{return Response.json({ok:false},{status:503});}
}
