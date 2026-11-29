"use client";
import {useState} from "react";
export default function RouterSetup(){
  const [busy,setBusy]=useState(false),[confirmed,setConfirmed]=useState(false),[notice,setNotice]=useState("");
  async function generate(){
    if(!confirmed||busy)return;
    setBusy(true);setNotice("");
    try{
      const response=await fetch("/router-live-agent.rsc?v=3",{cache:"no-store"});
      if(!response.ok)throw Error("Router installer template is unavailable");
      const template=await response.text();
      const marker="REPLACE_WITH_NEW_LIVE_TOKEN";
      if(!template.includes(marker)||!template.includes("/api/router/live"))throw Error("Invalid router installer template");
      const token=Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,"0")).join("");
      const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token))),b=>b.toString(16).padStart(2,"0")).join("");
      const source=template.slice(template.indexOf("{")).replace(marker,token);
      const installer=[
        '# Sokoni WiFi private installer. Delete this file after import.',
        ':if ([:len [/ip hotspot find where name="cw-hotspot"]] != 1) do={ :error "Expected hotspot cw-hotspot not found"; }',
        '/system scheduler disable [find where name="sokoni-test-poll"]',
        '/system scheduler remove [find where name="sokoni-live-poll"]',
        '/system script remove [find where name="sokoni-live-agent"]',
        '/system script add name="sokoni-live-agent" policy=ftp,read,write,policy,test,password,sensitive source='+source,
        '/system scheduler add name="sokoni-live-poll" interval=30s start-time=startup policy=ftp,read,write,policy,test,password,sensitive on-event="sokoni-live-agent"',
        ':put "SOKONI LIVE AGENT INSTALLED";',
      ].join("\n")+"\n";
      const result=await fetch("/api/admin/router-setup",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({tokenHash:digest,confirmed:true})});
      const payload=await result.json();
      if(!result.ok)throw Error(payload.error||"Pairing failed");
      const url=URL.createObjectURL(new Blob([installer],{type:"text/plain"}));
      const a=document.createElement("a");a.href=url;a.download="sokoni-router-install-v3.rsc";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
      setNotice("Router paired. Your private installer was generated. Upload it in WebFig Files, then import it. Do not share the installer.");
    }catch(e){setNotice(e instanceof Error?e.message:"Setup failed.");}finally{setBusy(false);setConfirmed(false);}
  }
  return <main style={{maxWidth:680,margin:"32px auto",padding:20}}><a href="/billing">← Production billing</a><h1>Connect MikroTik to production billing</h1><p>Generate a private installer in your browser. No manual Vercel token configuration is needed. Only its cryptographic hash is stored on our server.</p><section className="panel padded"><h2>1. Generate installer</h2><label><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> I own this router and authorize pairing or replacing the previous pairing. I have no active paid access or unresolved pilot payments.</label><button className="primary" disabled={!confirmed||busy} onClick={generate}>{busy?"Preparing…":"Generate private MikroTik installer"}</button><p role="status">{notice}</p></section><section className="panel padded"><h2>2. Install on your router</h2><p>Keep your Ethernet management connection open. Upload the downloaded file to WebFig → Files (root directory), then run this one command in MikroTik Terminal:</p><pre style={{overflow:"auto",whiteSpace:"pre-wrap"}}>/import file-name=sokoni-router-install-v3.rsc</pre><p>After success, delete the installer from WebFig and your Downloads folder. It contains a private router credential. Do not upload it to GitHub or send it to anyone.</p><h2>3. Verify connection</h2><p>Open production billing and check whether the router is reporting. Complete the free hardware access test before accepting payment.</p><a href="/billing">Open production billing</a></section></main>;
}
