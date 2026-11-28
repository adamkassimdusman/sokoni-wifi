"use client";
import { useState } from "react";

export default function PayheroTestPage() {
  const [data,setData] = useState<any>(null);
  const [phone,setPhone] = useState("");
  const [confirm,setConfirm] = useState(false);
  const [reconciled,setReconciled] = useState(false);
  const [busy,setBusy] = useState(false);
  const [notice,setNotice] = useState("");
  async function call(action?: "start"|"verify"|"retry") {
    setBusy(true);
    setNotice("");
    try {
      const res = await fetch("/api/payments/payhero-test", action ? {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(action === "start" || action === "retry" ? {action,phone,confirm:"I AUTHORIZE KSH 1",reconciled,previousReference:data?.test?.external_reference} : {action})} : {cache:"no-store"});
      const result = await res.json();
      if (!res.ok) { setNotice(result.error || "Request failed"); return; }
      if (!action) setData(result);
      else { setNotice("Test status: " + result.status + (result.receipt ? " • Receipt: " + result.receipt : "")); setData((d:any)=>({...d,retryAvailable:false,test:{status:result.status}})); }
    } catch { setNotice("Request outcome unknown. Check status before doing anything else."); }
    finally { setBusy(false); setConfirm(false); setReconciled(false); }
  }
  return <main style={{maxWidth:640,margin:"40px auto",padding:24}}>
    <a href="/">Back to dashboard</a>
    <h1>PayHero integration test</h1>
    <p>Owner-only diagnostic. Customer payments are disabled. Checking the connection does not charge anything.</p>
    <button className="primary" disabled={busy} onClick={()=>call()}>Check PayHero connection</button>
    {data?.connection && <section>
      <p>API authentication: {data.connection.authenticated ? "Connected" : "Not verified"}</p>
      <p>Configured channel: {data.connection.channelMatched ? "Found" : "Not verified"}</p>
      <p>Live KSh 1 test: {data.chargingEnabled ? "Enabled for owner only" : "Disabled"}</p>
    </section>}
    {data && <p>Service wallet: {data.wallet ? "KSh " + data.wallet.balance.toLocaleString("en-KE") : "Unable to verify balance"}</p>}
    {data && !data.connection && <p>Channel connection could not be checked.</p>}
    {data?.history && <section><h2>PayHero account history (read-only)</h2><p>Checked {data.history.recordsChecked} of {data.history.totalRecords} records.</p>{data.history.matches.map((m:any)=><p key={m.reference}>{m.reference}: {m.found ? "Reference found" : "No exact reference in checked records"}</p>)}<p>Missing references do not prove a payment failed.</p></section>}
    {data && !data.history && <p>Account history could not be checked.</p>}
    {data?.test && <section>
      <p>Recorded test status: {data.test.status}</p>
      <p>Initiation diagnostic: {data.diagnostic || "Not retained for this earlier attempt"}</p>
      <p>Original test reference: {data.test.external_reference || "Refresh connection check"}</p>
      <p>Provider reference recorded: {data.test.has_provider_reference ? "Yes" : "No"}</p>
      <p>Checkout reference recorded: {data.test.has_checkout_reference ? "Yes" : "No"}</p>
      <p>Attempted at: {data.test.created_at ? new Date(data.test.created_at).toLocaleString("en-KE", {timeZone:"Africa/Nairobi"}) : "Refresh connection check"} (Kenya time)</p>
      <button disabled={busy} onClick={()=>call("verify")}>Verify existing test</button>
      <p>Do not initiate another payment if the first result is uncertain.</p>
    </section>}
    {data?.archived && <p>Original attempt preserved: {data.archived.external_reference} ({data.archived.original_status})</p>}
    {data?.chargingEnabled && data.connection?.channelMatched && (!data.test || data.retryAvailable) && <form onSubmit={e=>{e.preventDefault(); if(confirm && !busy && (!data.test || reconciled)) void call(data.test ? "retry" : "start");}}> 
      <h2>{data.test ? "Change number and retry once" : "One live KSh 1 test"}</h2>
      {data.test && <label><input type="checkbox" checked={reconciled} onChange={e=>setReconciled(e.target.checked)}/> I checked PayHero and the original M-Pesa account and confirmed no transaction or debit from the earlier attempt. I will not retry if its outcome is uncertain.</label>}
      <p>This sends a real payment request to your own phone. PayHero fees may apply. No internet entitlement is issued by this diagnostic.</p>
      <label>Your M-Pesa number<input type="tel" required value={phone} onChange={e=>setPhone(e.target.value)} maxLength={30}/></label>
      <label><input type="checkbox" checked={confirm} onChange={e=>setConfirm(e.target.checked)}/> I authorize one real KSh 1 payment request to my phone.</label>
      <button className="primary" disabled={busy || !confirm || (data.test && !reconciled)}>Send KSh 1 STK Push</button>
    </form>}
    <p role="status">{notice}</p>
    <p>Provider confirmation is not a WiFi activation or a full reconciliation.</p>
  </main>;
}
