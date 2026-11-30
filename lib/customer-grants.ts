import {randomBytes} from "node:crypto";
import type {DB} from "./db";
import {audit} from "./service";

// Caller holds the settings row lock and has received an authenticated router poll.
// A verified payment remains durable when the router is offline; no expiry starts then.
export async function queueVerifiedCheckout(d:DB){
 const [o]=(await d.query("SELECT * FROM payhero_checkout WHERE status='verified' AND receipt IS NOT NULL AND grant_id IS NULL ORDER BY verified_at ASC LIMIT 1 FOR UPDATE")).rows;
 if(!o)return;
 const [other]=(await d.query("SELECT id FROM live_access WHERE mac=$1 AND revoked_at IS NULL AND expires_at>now() LIMIT 1",[o.mac])).rows;
 if(other)return;
 const duplicate=(await d.query("SELECT id FROM live_access WHERE receipt=$1",[o.receipt])).rows.length;
 if(duplicate){await d.query("UPDATE payhero_checkout SET status='review',diagnostic='DUPLICATE_RECEIPT' WHERE id=$1",[o.id]);return;}
 const id=randomBytes(8).toString("hex");
 await d.query("INSERT INTO live_access(id,mac,package_id,package_name,amount_minor,receipt,source,minutes,download,upload,expires_at,actor) VALUES($1,$2,$3,$4,$5,$6,'payhero_verified',$7,$8,$9,now()+make_interval(mins => $7::integer),'payhero-checkout')",[id,o.mac,o.package_id,o.package_name,o.amount_minor,o.receipt,o.minutes,o.download,o.upload]);
 await d.query("UPDATE payhero_checkout SET status='paid',grant_id=$2,diagnostic=NULL WHERE id=$1",[o.id,id]);
 await audit(d,"payhero","checkout.access_queued",{id:o.id,grant:id});
}
