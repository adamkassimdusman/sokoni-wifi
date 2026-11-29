import { test } from "node:test";
import assert from "node:assert/strict";
import { matchingCallback } from "../lib/payments/payhero-pilot";
const order={id:"SW-0123456789abcdef0123456789abcdef",phone:"254712345678",amount_minor:1000};
const body={status:true,response:{ResultCode:0,Status:"Success",ExternalReference:order.id,Amount:10,Phone:"+254712345678",CheckoutRequestID:"checkout-example",MpesaReceiptNumber:"ABCD123456"}};
test("matches exact expected amount, reference, phone and success receipt",()=>assert.deepEqual(matchingCallback(body,order),{checkout:"checkout-example",receipt:"ABCD123456"}));
test("rejects wrong payment amount, device order, phone, receipt and result",()=>{
for(const change of [{Amount:1},{ExternalReference:"different"},{Phone:"0711111111"},{ResultCode:1},{MpesaReceiptNumber:"bad"},{CheckoutRequestID:""}])assert.equal(matchingCallback({...body,response:{...body.response,...change}},order),null);
assert.equal(matchingCallback({...body,status:false},order),null);
});
