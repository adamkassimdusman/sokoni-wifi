"use client";
import {useEffect,useState} from "react";
import {useRouter} from "next/navigation";
export default function CheckoutWatch({id,verify,expires}:{id:string;verify:boolean;expires:string|null}){
 const router=useRouter(),[now,setNow]=useState(Date.now());
 useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer);},[]);
 useEffect(()=>{let running=false;let stopped=false;const timer=setInterval(async()=>{
  if(running||document.hidden)return;running=true;
  try{if(verify)await fetch("/api/admin/customer-checkout",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"verify",id})});if(!stopped)router.refresh();}catch{}finally{running=false;}
 },20000);return()=>{stopped=true;clearInterval(timer);};},[id,verify,router]);
 const left=expires?Math.max(0,Math.ceil((new Date(expires).getTime()-now)/1000)):null;
 return <div>{left!==null&&<p suppressHydrationWarning><strong>Remaining time: {Math.floor(left/3600)}h {Math.floor(left%3600/60)}m {left%60}s</strong></p>}<small>Automatic status refresh every 20 seconds while this page is open.</small></div>;
}
