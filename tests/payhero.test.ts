import { test } from "node:test";
import assert from "node:assert/strict";
import { payheroConfig, checkPayhero, initiatePayhero, verifyPayhero } from "../lib/payments/payhero";
const config = payheroConfig({PAYHERO_AUTH_TOKEN:"Basic dGVzdDp0ZXN0",PAYHERO_CHANNEL_ID:"133"});
const mock = (body: unknown, status=200): typeof fetch => async () => Response.json(body,{status});
test("PayHero auth accepts raw or prefixed Basic token and rejects malformed configuration",()=>{
  assert.equal(config.authorization,"Basic dGVzdDp0ZXN0");
  assert.equal(payheroConfig({PAYHERO_AUTH_TOKEN:"dGVzdDp0ZXN0",PAYHERO_CHANNEL_ID:"133"}).channelId,133);
  assert.throws(()=>payheroConfig({PAYHERO_AUTH_TOKEN:"Bearer xyz",PAYHERO_CHANNEL_ID:"133"}));
});
test("read-only channel check matches only configured ID",async()=>{
  assert.equal((await checkPayhero(config,mock({payment_channels:[{id:133}]}))).channelMatched,true);
  assert.equal((await checkPayhero(config,mock({payment_channels:[{id:134}]}))).channelMatched,false);
  await assert.rejects(checkPayhero(config,mock({},401)));
});
test("initiation uses integer KES, server-side references and remains queued",async()=>{
  const transport:typeof fetch=async (url,init)=>{
    assert.equal(url,"https://backend.payhero.co.ke/api/v2/payments");
    assert.equal(init?.method,"POST");
    assert.deepEqual(JSON.parse(String(init?.body)),{amount:1,phone_number:"0712345678",channel_id:133,provider:"m-pesa",external_reference:"TEST-1"});
    return Response.json({success:true,status:"QUEUED",reference:"ref-1",CheckoutRequestID:"checkout-1"},{status:201});
  };
  assert.deepEqual(await initiatePayhero({phone:"254712345678",reference:"TEST-1",amountMinor:100},config,transport),{reference:"ref-1",checkoutId:"checkout-1"});
  await assert.rejects(initiatePayhero({phone:"254712345678",reference:"TEST-1",amountMinor:50},config,transport));
});
test("verification requires stored reference, provider and authentic server status",async()=>{
  const input={reference:"ref-1",checkoutId:"checkout-1"};
  const body={reference:"ref-1",provider:"m-pesa",status:"SUCCESS",success:true,provider_reference:"SAE3YULR0Y",CheckoutRequestID:"checkout-1"};
  assert.deepEqual(await verifyPayhero(input,config,mock(body)),{status:"provider_confirmed",receipt:"SAE3YULR0Y"});
  assert.deepEqual(await verifyPayhero(input,config,mock({...body,status:"QUEUED"})),{status:"pending"});
  await assert.rejects(verifyPayhero(input,config,mock({...body,reference:"different"})));
  await assert.rejects(verifyPayhero(input,config,mock({...body,CheckoutRequestID:"different"})));
  await assert.rejects(verifyPayhero(input,config,mock({...body,provider_reference:""})));
  await assert.rejects(verifyPayhero(input,config,mock({...body,success:false})));
});

test("authenticated provider status may omit checkout ID as documented, but must match original reference and receipt",async()=>{
 const input={reference:"ref-1",checkoutId:"checkout-1"};
 const body={reference:"ref-1",provider:"m-pesa",status:"SUCCESS",success:true,provider_reference:"SAE3YULR0Y",third_party_reference:"SAE3YULR0Y",CheckoutRequestID:""};
 assert.deepEqual(await verifyPayhero(input,config,mock(body)),{status:"provider_confirmed",receipt:"SAE3YULR0Y"});
 await assert.rejects(verifyPayhero(input,config,mock({...body,third_party_reference:"OTHER12345"})));
});
