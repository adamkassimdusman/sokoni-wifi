import test from "node:test";
import assert from "node:assert/strict";
import { allowedOwner, OWNER_EMAIL, validatePassword } from "../lib/owner";
import {
  automaticPaymentsReady,
  callbackSchema,
  matchCallback,
  requestSTK,
} from "../lib/payments/lipaharaka";
import { POST } from "../app/api/payments/lipaharaka/callback/route";
test("only configured owner is allowed; passwords respect bcrypt byte limit", () => {
  process.env.ADMIN_BOOTSTRAP_EMAIL = OWNER_EMAIL;
  assert.equal(allowedOwner(OWNER_EMAIL.toUpperCase()), true);
  assert.equal(allowedOwner("admin@sokoni.local"), false);
  assert.equal(allowedOwner("customer@example.com"), false);
  assert.throws(() => validatePassword("short"));
  assert.throws(() => validatePassword("🔒".repeat(19)));
  validatePassword("a long secure passphrase");
});
test("unverified and replayed callbacks never approve payments", async () => {
  assert.equal(automaticPaymentsReady, false);
  for (let i = 0; i < 2; i++) assert.equal((await POST()).status, 503);
});
test("callback matching rejects wrong amount, payer and references", () => {
  const event = callbackSchema.parse({
    event: "payment.updated",
    payment_id: 1,
    status: "completed",
    amount: 10,
    phone: "254712345678",
    receipt: "R1",
    checkout_request_id: "C1",
    timestamp: "2026-11-28T10:00:00Z",
  });
  const order = {
    checkout_id: "C1",
    provider_payment_id: 1,
    amount_minor: 1000,
    phone: "254712345678",
  };
  matchCallback(event, order);
  for (const change of [
    { amount_minor: 2000 },
    { phone: "254711111111" },
    { checkout_id: "other" },
    { provider_payment_id: 2 },
  ])
    assert.throws(() => matchCallback(event, { ...order, ...change }));
  for (const status of ["failed", "cancelled"] as const)
    matchCallback(
      { ...event, status, amount: null, phone: null, receipt: null },
      order,
    );
});
test("STK adapter sends whole shillings; accepted prompt remains pending", async () => {
  let calls = 0;
  const fake = (async (url: any, options: any) => {
    calls++;
    assert.equal(
      String(url),
      "https://lipaharakaapis.co.ke/api.php?action=api_stk",
    );
    assert.equal(options.body.get("amount"), "10");
    assert.equal(options.body.get("channel_id"), "16");
    return Response.json({
      ok: 1,
      payment_id: 1,
      provider: { CheckoutRequestID: "C1", ResponseCode: "0" },
    });
  }) as typeof fetch;
  assert.equal(
    (
      await requestSTK(
        { phone: "254712345678", amountMinor: 1000 },
        { apiKey: "test-only", channelId: "16" },
        fake,
      )
    ).status,
    "pending",
  );
  await assert.rejects(
    requestSTK(
      { phone: "254712345678", amountMinor: 101 },
      { apiKey: "test-only", channelId: "16" },
      fake,
    ),
  );
  assert.equal(calls, 1);
});
test("provider failures and ambiguous responses are not retried", async () => {
  for (const response of [
    new Response("denied", { status: 401 }),
    Response.json({ ok: 0 }),
  ]) {
    let calls = 0;
    await assert.rejects(
      requestSTK(
        { phone: "254712345678", amountMinor: 100 },
        { apiKey: "test", channelId: "16" },
        (async () => {
          calls++;
          return response;
        }) as typeof fetch,
      ),
    );
    assert.equal(calls, 1);
  }
});
