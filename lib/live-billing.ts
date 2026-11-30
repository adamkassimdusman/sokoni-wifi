import { randomBytes, createHash, timingSafeEqual } from "node:crypto";
import { rows, tx } from "./db";
import { audit } from "./service";
import { routerAuthorized } from "./router-test";
import { queueVerifiedCheckout } from "./customer-grants";

export const productionBilling = () => Boolean(process.env.VERCEL) || process.env.NODE_ENV === "production";
const envTokenReady = () => /^[a-f0-9]{64}$/.test(process.env.ROUTER_LIVE_TOKEN || "") && process.env.ROUTER_LIVE_TOKEN !== process.env.ROUTER_AGENT_TOKEN;
export async function liveTokenReady() {
  if(envTokenReady())return true;
  return (await rows("SELECT id FROM live_router_pairing WHERE id=1")).length===1;
}
export async function liveRouterAuthorized(header:string|null) {
  if(envTokenReady())return routerAuthorized(header,process.env.ROUTER_LIVE_TOKEN);
  if(!header||!/^Bearer [a-f0-9]{64}$/.test(header))return false;
  const [pair]=await rows("SELECT token_hash FROM live_router_pairing WHERE id=1");
  if(!pair||!/^[a-f0-9]{64}$/.test(pair.token_hash))return false;
  return timingSafeEqual(Buffer.from(pair.token_hash,"hex"),createHash("sha256").update(header.slice(7)).digest());
}
export const manualBillingEnabled = async () => process.env.LIVE_MANUAL_BILLING_ENABLED === "1" && await liveTokenReady();
export async function pairRouter(tokenHash:string,actor:string) {
  if(!/^[a-f0-9]{64}$/.test(tokenHash)||envTokenReady())throw Error("Existing environment credential or invalid hash");
  await tx(async d=>{
    await d.query("SELECT id FROM settings WHERE id=1 FOR UPDATE");
    if((await d.query("SELECT id FROM live_access WHERE expires_at>now() AND revoked_at IS NULL LIMIT 1")).rows.length)throw Error("Existing active grants; do not rotate now");
    if((await d.query("SELECT id FROM payhero_live_pilot WHERE status IN ('initiating','pending','unknown','review') LIMIT 1")).rows.length)throw Error("Unresolved payment; do not rotate now");
    if((await d.query("SELECT id FROM payhero_checkout WHERE status IN (\'initiating\',\'pending\',\'unknown\',\'review\',\'verified\') LIMIT 1")).rows.length)throw Error("Unresolved checkout payment; do not rotate now");
    await d.query("INSERT INTO live_router_pairing(id,token_hash) VALUES(1,$1) ON CONFLICT(id) DO UPDATE SET token_hash=$1,paired_at=now()",[tokenHash]);
    await d.query("DELETE FROM live_router_state WHERE id=1");
    await audit(d,actor,"router.paired");
  });
}
const idPattern = /^[0-9a-f]{16}$/;
export function validMac(value: unknown): value is string {
  return typeof value === "string" && /^(?:[0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(value) && value !== "00:00:00:00:00:00" && (parseInt(value.slice(0,2),16)&1)===0;
}
export function parseRouterReport(raw: string) {
  if (raw.length > 2500) throw Error("Report too large");
  const [verb,total,trial,ids,...extra] = raw.split("|");
  if (verb !== "POLL" || extra.length || !/^\d{1,3}$/.test(total||"") || !/^\d{1,3}$/.test(trial||"") || ids===undefined) throw Error("Invalid report");
  const active = ids ? ids.split(",") : [];
  const activeCount = Number(total), trialCount = Number(trial);
  if (active.length > 64 || active.some(id=>!idPattern.test(id)) || new Set(active).size !== active.length || trialCount+active.length>activeCount) throw Error("Invalid report");
  return {activeCount,trialCount,active};
}
export function grantCommand(grant: {id:string;mac:string;expires_at:unknown;upload:number;download:number}, now = Date.now()) {
  const seconds = Math.floor((+new Date(grant.expires_at as string)-now)/1000)-5;
  if (!idPattern.test(grant.id)||!validMac(grant.mac)||!Number.isSafeInteger(seconds)||seconds<=0||seconds>2678400||!Number.isInteger(grant.upload)||!Number.isInteger(grant.download)||grant.upload<1||grant.download<1||grant.upload>1000||grant.download>1000) return "NO_JOB";
  return ["GRANT",grant.id,grant.mac,randomBytes(24).toString("hex"),seconds,grant.upload,grant.download].join("|");
}
export async function getLiveStatus() {
  const [router] = await rows("SELECT * FROM live_router_state WHERE id=1");
  const online = !!router && Date.now()-new Date(router.seen_at).getTime()<90000;
  const grants = await rows("SELECT *, CASE WHEN revoked_at IS NOT NULL THEN 'revoked' WHEN expires_at<=now() THEN 'expired' WHEN last_seen>now()-interval '90 seconds' THEN 'active' ELSE 'pending' END AS status FROM live_access ORDER BY created_at DESC LIMIT 500");
  return {router:router ? {...router,online} : null, grants, configured:await liveTokenReady(), manualEnabled:await manualBillingEnabled()};
}
export async function pollLiveRouter(raw: string) {
  const report = parseRouterReport(raw);
  return tx(async d=>{
    await d.query("SELECT id FROM settings WHERE id=1 FOR UPDATE");
    await d.query("INSERT INTO live_router_state(id,seen_at,active_count,managed_count,trial_count) VALUES(1,now(),$1,$2,$3) ON CONFLICT(id) DO UPDATE SET seen_at=now(),active_count=$1,managed_count=$2,trial_count=$3",[report.activeCount,report.active.length,report.trialCount]);
    await queueVerifiedCheckout(d);
    // Report only known active sessions. Expired/revoked or unknown IDs are removed first.
    const active = new Set(report.active);
    const all = (await d.query("SELECT * FROM live_access WHERE expires_at>now() AND revoked_at IS NULL ORDER BY last_offer ASC NULLS FIRST,created_at ASC FOR UPDATE")).rows;
    const valid = new Set(all.map(g=>g.id));
    for (const g of all) if (!active.has(g.id) && g.last_seen) await d.query("UPDATE live_access SET last_seen=NULL WHERE id=$1",[g.id]);
    for (const id of report.active) if (!valid.has(id)) return "REVOKE|"+id;
    for (const id of report.active) await d.query("UPDATE live_access SET last_seen=now(),first_seen=COALESCE(first_seen,now()) WHERE id=$1 AND expires_at>now() AND revoked_at IS NULL",[id]);
    const pending = all.find(g=>!active.has(g.id) && (!g.last_offer || Date.now()-new Date(g.last_offer).getTime()>25000) && new Date(g.expires_at).getTime()-Date.now()>10000);
    if (!pending) return "NO_JOB";
    const command = grantCommand(pending);
    if (command !== "NO_JOB") await d.query("UPDATE live_access SET last_offer=now(),last_seen=NULL WHERE id=$1",[pending.id]);
    return command;
  });
}
export async function issueLiveAccess(input:{mac:string;packageId:string;receipt?:string;test:boolean;confirmed:boolean},actor:string) {
  if (!(await liveTokenReady()) || !validMac(input.mac) || !input.confirmed) throw Error("Confirm a valid device and configure the new live router token");
  if (!input.test && !(await manualBillingEnabled())) throw Error("Manual paid activation is disabled until hardware testing passes");
  if (!input.test && (!input.receipt || !/^[A-Z0-9]{8,20}$/.test(input.receipt))) throw Error("Enter the independently verified M-Pesa receipt");
  return tx(async d=>{
    await d.query("SELECT id FROM settings WHERE id=1 FOR UPDATE");
    const router = (await d.query("SELECT seen_at FROM live_router_state WHERE id=1")).rows[0];
    if (!router || Date.now()-new Date(router.seen_at).getTime()>=90000) throw Error("Live router not reporting; do not collect payment");
    if ((await d.query("SELECT id FROM live_access WHERE mac=$1 AND revoked_at IS NULL AND expires_at>now()",[input.mac])).rows.length) throw Error("Device already has an unexpired grant");
    if ((await d.query("SELECT id FROM payhero_checkout WHERE mac=$1 AND status IN (\'initiating\',\'pending\',\'unknown\',\'review\',\'verified\') LIMIT 1",[input.mac])).rows.length) throw Error("Device already has a checkout payment in progress");
    const pkg=(await d.query("SELECT * FROM packages WHERE id=$1 AND active=true AND price_minor>0",[input.packageId])).rows[0];
    if (!pkg || pkg.minutes>44640) throw Error("Package unavailable or longer than 31 days");
    const receipt=input.test ? null : input.receipt!;
    if (receipt && (await d.query("SELECT receipt FROM orders WHERE receipt=$1 UNION ALL SELECT receipt FROM payhero_owner_test WHERE receipt=$1 UNION ALL SELECT receipt FROM payhero_checkout WHERE receipt=$1 UNION ALL SELECT receipt FROM payhero_post_kyc_test WHERE receipt=$1 UNION ALL SELECT receipt FROM payhero_live_pilot WHERE receipt=$1",[receipt])).rows.length) throw Error("Receipt already recorded");
    const id=randomBytes(8).toString("hex");
    const minutes=input.test?2:pkg.minutes;
    await d.query("INSERT INTO live_access(id,mac,package_id,package_name,amount_minor,receipt,source,minutes,download,upload,expires_at,actor) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,now()+make_interval(mins => $8::integer),$11)",[id,input.mac,pkg.id,pkg.name,input.test?0:pkg.price_minor,receipt,input.test?"hardware_test":"manual_verified",minutes,pkg.download,pkg.upload,actor]);
    await audit(d,actor,"live_access.created",{id,source:input.test?"hardware_test":"manual_verified"});
    return id;
  });
}
export async function revokeLiveAccess(id:string,actor:string) {
  if (!idPattern.test(id)) throw Error("Invalid grant");
  await tx(async d=>{
    await d.query("UPDATE live_access SET revoked_at=COALESCE(revoked_at,now()) WHERE id=$1",[id]);
    await audit(d,actor,"live_access.revoked",{id});
  });
}
