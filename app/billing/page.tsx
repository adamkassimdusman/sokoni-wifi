"use client";
import { useEffect,useState } from "react";
import { Router,Wallet,ShieldCheck,RefreshCw } from "lucide-react";

export default function LiveBilling() {
  const [data,setData]=useState<any>(null);
  const [mac,setMac]=useState("");
  const [packageId,setPackageId]=useState("");
  const [receipt,setReceipt]=useState("");
  const [test,setTest]=useState(true);
  const [confirm,setConfirm]=useState(false);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState("");
  const refresh=async()=>{
    const res=await fetch("/api/admin/live-billing",{cache:"no-store"});
    if(!res.ok){if(res.status===401){setData(null);throw Error("Administrator session expired. Sign in using the Dashboard link, then return here.");}throw Error("Live billing data unavailable.");}
    const d=await res.json();
    setData(d);
    setPackageId(p=>p||d.packages[0]?.id||"");
  };
  useEffect(()=>{refresh().catch(e=>setNotice(e.message));const timer=setInterval(()=>refresh().catch(()=>{}),15000);return()=>clearInterval(timer)},[]);
  async function act(body:object) {
    setBusy(true);setNotice("");
    try {
      const res=await fetch("/api/admin/live-billing",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
      const result=await res.json();
      if(!res.ok)throw Error(result.error||"Request failed");
      setNotice(body && "action" in body && body.action==="revoke"?"Revocation recorded; router will enforce it on next poll.":"Access queued. Activation is confirmed only by a real router report.");
      await refresh();setConfirm(false);setReceipt("");
    }catch(e){setNotice(e instanceof Error?e.message:"Request failed");}finally{setBusy(false);}
  }
  const stamp=(v:any)=>v?new Date(v).toLocaleString("en-KE",{timeZone:"Africa/Nairobi"}):"Never";
  const p=data?.packages?.find((p:any)=>p.id===packageId);
  const blocked=busy?"Submitting request…":!data?.configured?"Router pairing is missing.":!data?.router?.online?"Router is not reporting. Run the MikroTik agent and refresh.":!/^([0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(mac.trim())?"Enter a valid device MAC address.":!p?"Select an available package.":!confirm?"Tick the device confirmation checkbox.":!test&&!data.manualEnabled?"Paid access is not enabled.":"";
  return <main style={{maxWidth:1050,margin:"32px auto",padding:20}}>
    <a href="/">← Dashboard</a>
    <h1>Production billing</h1><p><a href="/checkout-pilot">Customer checkout pilot — real payment and router activation</a></p>
    <p>Actual MikroTik access records, independently checked payments, and fixed expiry. No simulated authorizations.</p>
    <p role="status">{notice}</p>
    {!data ? <p>Loading live records…</p>:<>
      <section className="panel padded">
        <h2><Router size={20}/> Router connection</h2>
        <p>Agent credentials: {data.configured?"Configured":"Pair your router"}</p>
        <p><a href="/router-setup">Generate private router installer</a></p>
        <p>Router: {data.router?.online?"Reporting":"Not reporting"}</p>
        <p>Last report: {data.router?.seen_at?new Date(data.router.seen_at).toLocaleString("en-KE",{timeZone:"Africa/Nairobi"}):"None"}</p>
        <p>Active connections: {data.router?.online?data.router.active_count:"Unavailable"} · Native trials: {data.router?.online?data.router.trial_count:"Unavailable"}</p>
        <button onClick={()=>refresh().catch(e=>setNotice(e.message))}><RefreshCw size={16}/> Refresh</button>
      </section>
      <section className="panel padded">
        <h2><Wallet size={20}/> Issue access</h2>
        <p><a href="/payhero-pilot">Automatic M-Pesa collection — owner pilot</a>. Public checkout remains locked pending hardware and payment verification. Manual paid access is {data.manualEnabled?"enabled":"locked until real hardware testing passes"}.</p>
        <form onSubmit={e=>{e.preventDefault();if(blocked){setNotice(blocked);return;}void act({action:"issue",mac:mac.trim(),packageId,receipt,test,confirmed:true});}}>
          <label>Device MAC from MikroTik host list<input autoComplete="off" spellCheck={false} value={mac} onChange={e=>{setMac(e.target.value);setConfirm(false)}} placeholder="02:00:00:00:00:01" required maxLength={17}/></label>
          <label>Package<select value={packageId} onChange={e=>{setPackageId(e.target.value);setConfirm(false)}}>{data.packages.map((p:any)=><option key={p.id} value={p.id}>{p.name} — KSh {p.price_minor/100} — {p.minutes} min</option>)}</select></label>
          <label><input type="checkbox" checked={test} onChange={e=>{setTest(e.target.checked);setConfirm(false)}} disabled={!data.manualEnabled}/> Physical hardware test (KSh 0, 2 minutes)</label>
          {!test&&<label>Verified M-Pesa receipt<input value={receipt} onChange={e=>{setReceipt(e.target.value);setConfirm(false)}} required maxLength={20}/></label>}
          <p>Duration: {test?2:p?.minutes??"—"} minutes · Amount: KSh {test?0:(p?.price_minor??0)/100} · Speed: {p?.download??"—"} / {p?.upload??"—"} Mbps</p>
          <label><input type="checkbox" checked={confirm} onChange={e=>setConfirm(e.target.checked)}/> {test?"I confirmed this is my own currently connected, unauthorized test device.":"I independently checked this exact receipt, merchant, amount and payment status in the payment provider, and confirmed the customer's device."}</label>
          {blocked&&<p role="status" style={{color:"#925c0b",margin:"10px 0"}}>{blocked}</p>}
          <button type="submit" className="primary" disabled={busy} aria-busy={busy}>{test?"Queue real 2-minute access":"Record verified payment and activate"}</button>
        </form>
        {notice&&<p role="status" style={{padding:12,border:"1px solid currentColor",borderRadius:8}}>{notice}</p>}
        <p><ShieldCheck size={16}/> Expiry starts when access is issued. Pending is not active. Do not accept payments until the router is verified.</p>
      </section>
      <section className="panel padded">
        <h2>Actual access ledger</h2><p>Delivery diagnostics distinguish a queued record from a command offered to MikroTik and actual router acknowledgement. Offered does not mean activated.</p>
        <div className="table-wrap"><table><thead><tr><th>Device / package</th><th>Payment</th><th>Access status</th><th>Router delivery (EAT)</th><th>Expires (EAT)</th><th>Action</th></tr></thead><tbody>
          {data.grants.map((g:any)=><tr key={g.id}><td>{g.mac}<small>{g.package_name}</small></td><td>KSh {g.amount_minor/100}<small>{g.receipt||"Hardware test"}</small></td><td>{g.status}</td><td><strong>{g.first_seen?"Router confirmed":g.last_offer?"Offered, not confirmed":"Not offered"}</strong><small>Last offer: {stamp(g.last_offer)}</small><small>First confirmation: {stamp(g.first_seen)}</small></td><td>{new Date(g.expires_at).toLocaleString("en-KE",{timeZone:"Africa/Nairobi"})}</td><td>{["active","pending"].includes(g.status)&&<button disabled={busy} onClick={()=>act({action:"revoke",id:g.id})}>Revoke</button>}</td></tr>)}
        </tbody></table></div>
        {!data.grants.length&&<p>No real billing records yet.</p>}
      </section>
    </>}
    <p><a href="/payhero-pilot">Automatic M-Pesa owner pilot</a> · <a href="/payhero-test">PayHero diagnostics</a> · <a href="/portal">Customer portal</a></p>
  </main>;
}
