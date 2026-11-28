"use client";
import { useEffect, useState } from "react";

export default function RouterTestPage() {
  const [owner, setOwner] = useState<boolean | null>(null);
  const [ip, setIp] = useState("");
  const [mac, setMac] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  useEffect(() => {
    fetch("/api/me", { cache: "no-store" }).then(r => r.json())
      .then(d => setOwner(d.admin?.role === "owner")).catch(() => setOwner(false));
  }, []);
  if (owner === null) return <main>Checking owner session…</main>;
  if (!owner) return <main><a href="/">Sign in as owner</a></main>;
  return <main style={{maxWidth: 620, margin: "40px auto", padding: 24}}>
    <a href="/">Back to dashboard</a>
    <h1>Router hardware test</h1>
    <p>Zero-charge test only. Confirm the current IP and MAC from MikroTik for your own phone. The router must claim this job within 60 seconds.</p>
    <form onSubmit={async e => {
      e.preventDefault();
      if (busy || !confirm) return;
      setBusy(true);
      setStatus("");
      try {
        const r = await fetch("/api/router/test-job", { method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify({ ip: ip.trim(), mac: mac.trim().toUpperCase(), confirmTest: true }) });
        const result = await r.text();
        setStatus(r.ok && result.startsWith("QUEUED|") ? "Test queued. Run the router claim script now. This is not confirmation of internet activation." : "Test not queued (" + r.status + "). Check configuration, login, device details or cooldown.");
      } catch { setStatus("Request outcome unknown. Check before retrying."); }
      finally { setBusy(false); setConfirm(false); }
    }}>
      <label>Phone hotspot IP<input required value={ip} onChange={e => setIp(e.target.value)} placeholder="10.20.30.200" maxLength={15} /></label>
      <label>Phone hotspot MAC<input required value={mac} onChange={e => setMac(e.target.value)} placeholder="02:00:00:00:00:01" maxLength={17} /></label>
      <label><input type="checkbox" checked={confirm} onChange={e => setConfirm(e.target.checked)} /> This is my own test device, currently not authorized.</label>
      <button type="submit" className="primary" disabled={busy || !confirm}>Queue 2-minute test (KSh 0)</button>
    </form>
    <p role="status">{status}</p>
    <p>Payments remain disabled. A queued job does not represent a payment or confirmed access.</p>
  </main>;
}
