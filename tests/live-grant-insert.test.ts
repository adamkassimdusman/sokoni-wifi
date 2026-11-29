import {test} from "node:test";
import assert from "node:assert/strict";
import {PGlite} from "@electric-sql/pglite";
import {readFileSync} from "node:fs";
test("production live_access insert accepts integer duration and preserves exact expiry",async()=>{
 const db=new PGlite();
 try {
  await db.exec(readFileSync("lib/schema.sql","utf8"));
  await db.query("INSERT INTO packages(id,name,minutes,price_minor,download,upload) VALUES('quick','Quick',60,1000,3,1)");
  await db.query("INSERT INTO live_access(id,mac,package_id,package_name,amount_minor,receipt,source,minutes,download,upload,expires_at,actor) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,now()+make_interval(mins => $8::integer),$11)",["0123456789abcdef","02:12:34:56:78:90","quick","Quick",0,null,"hardware_test",2,3,1,"test"]);
  const result=await db.query<{seconds:number}>("SELECT EXTRACT(epoch FROM expires_at-created_at)::int AS seconds FROM live_access");
  assert.equal(result.rows[0].seconds,120);
 } finally {await db.close();}
});
