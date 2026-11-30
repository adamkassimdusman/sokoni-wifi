import {test} from "node:test";
import assert from "node:assert/strict";
import {PGlite} from "@electric-sql/pglite";
import {readFileSync} from "node:fs";
import {queueVerifiedCheckout} from "../lib/customer-grants";
test("verified checkout creates one actual grant, with fixed duration; pending checkout does not",async()=>{
 const db=new PGlite();try{
 await db.exec(readFileSync("lib/schema.sql","utf8"));
 await db.query("INSERT INTO packages(id,name,minutes,price_minor,download,upload) VALUES('quick','Quick',60,1000,3,1)");
 await db.query("INSERT INTO payhero_checkout(id,mac,phone,package_id,package_name,amount_minor,minutes,download,upload,callback_hash,status) VALUES('test','02:12:34:56:78:90','254712345678','quick','Quick',1000,60,3,1,'hash','pending')");
 await queueVerifiedCheckout(db);assert.equal((await db.query("SELECT id FROM live_access")).rows.length,0);
 await db.query("UPDATE payhero_checkout SET status='verified',receipt='TEST123456',verified_at=now() WHERE id='test'");
 await queueVerifiedCheckout(db);await queueVerifiedCheckout(db);
 const g=await db.query<{seconds:number;receipt:string;source:string}>("SELECT EXTRACT(epoch FROM expires_at-created_at)::int AS seconds,receipt,source FROM live_access");
 assert.equal(g.rows.length,1);assert.equal(g.rows[0].seconds,3600);assert.equal(g.rows[0].receipt,"TEST123456");assert.equal(g.rows[0].source,"payhero_verified");
 const o=await db.query<{status:string;grant_id:string}>("SELECT status,grant_id FROM payhero_checkout");assert.equal(o.rows[0].status,"paid");assert.match(o.rows[0].grant_id,/^[a-f0-9]{16}$/);
 }finally{await db.close();}
});
