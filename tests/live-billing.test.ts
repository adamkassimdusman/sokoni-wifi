import {test} from "node:test";
import assert from "node:assert/strict";
import {validMac,parseRouterReport,grantCommand} from "../lib/live-billing";
test("router reports contain only bounded known-format identifiers and coherent counts",()=>{
  assert.deepEqual(parseRouterReport("POLL|3|1|0123456789abcdef"),{activeCount:3,trialCount:1,active:["0123456789abcdef"]});
  assert.deepEqual(parseRouterReport("POLL|0|0|"),{activeCount:0,trialCount:0,active:[]});
  for(const value of ["POLL|0|1|","POLL|1|0|bad","POLL|2|0|0123456789abcdef,0123456789abcdef","POLL|1|0|0123456789abcdef|x"])assert.throws(()=>parseRouterReport(value));
});
test("reject malformed and multicast MAC addresses",()=>{
  assert.equal(validMac("02:12:34:56:78:90"),true);
  assert.equal(validMac("00:00:00:00:00:00"),false);
  assert.equal(validMac("FF:FF:FF:FF:FF:FF"),false);
  assert.equal(validMac("02:12:34:56:78:90|extra"),false);
});
test("commands have a bounded remaining duration, speed and random password",()=>{
  const now=Date.now();
  const g={id:"0123456789abcdef",mac:"02:12:34:56:78:90",expires_at:new Date(now+120000).toISOString(),upload:1,download:3};
  const fields=grantCommand(g,now).split("|");
  assert.equal(fields[0],"GRANT");
  assert.equal(fields[1],g.id);
  assert.equal(fields[2],g.mac);
  assert.match(fields[3],/^[0-9a-f]{48}$/);
  assert.equal(fields[4],"115");
  assert.deepEqual(fields.slice(5),["1","3"]);
  assert.equal(grantCommand({...g,expires_at:new Date(now-1000).toISOString()},now),"NO_JOB");
  assert.equal(grantCommand({...g,download:1001},now),"NO_JOB");
  assert.equal(grantCommand({...g,id:"bad"},now),"NO_JOB");
});
