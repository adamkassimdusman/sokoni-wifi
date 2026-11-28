import { z } from "zod";
// Verified against https://lipaharakaapis.co.ke/developers, 28 November 2026.
// No documented C2B signature contract or authenticated status-query endpoint
// was found. This is deliberately NOT an authorization verifier.
export const automaticPaymentsReady = false;
export const paymentBlocker =
  "Payments are unavailable until callback authentication and router activation are verified.";
export const callbackSchema = z.object({
  event: z.literal("payment.updated"),
  payment_id: z.number().int().positive(),
  status: z.enum(["completed", "failed", "cancelled"]),
  amount: z.number().int().positive().nullable(),
  phone: z.string().nullable(),
  receipt: z.string().nullable(),
  checkout_request_id: z.string().min(1).max(200),
  timestamp: z.string().datetime({ offset: true }),
});
export type PaymentCallback = z.infer<typeof callbackSchema>;
export function matchCallback(
  event: PaymentCallback,
  order: {
    checkout_id: string;
    provider_payment_id: number;
    amount_minor: number;
    phone: string;
  },
) {
  if (
    event.checkout_request_id !== order.checkout_id ||
    event.payment_id !== order.provider_payment_id
  )
    throw new Error("Payment reference mismatch");
  if (
    event.status === "completed" &&
    (event.amount === null ||
      event.amount * 100 !== order.amount_minor ||
      event.phone !== order.phone ||
      !event.receipt?.trim())
  )
    throw new Error("Payment amount, payer or receipt mismatch");
  // Matching is necessary, but never proves sender authenticity.
}
export async function requestSTK(
  input: { phone: string; amountMinor: number },
  config: { apiKey: string; channelId: string },
  transport: typeof fetch = fetch,
) {
  if (!/^254[17]\d{8}$/.test(input.phone))
    throw new Error("Invalid Kenyan phone number");
  if (
    !Number.isSafeInteger(input.amountMinor) ||
    input.amountMinor < 100 ||
    input.amountMinor % 100 !== 0
  )
    throw new Error(
      "Lipa Haraka requires a whole-shilling amount of at least KSh 1",
    );
  if (!config.apiKey || !/^\d+$/.test(config.channelId))
    throw new Error("Payment provider is not configured");
  const response = await transport(
    "https://lipaharakaapis.co.ke/api.php?action=api_stk",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": "SokoniWiFi/1.0",
      },
      body: new URLSearchParams({
        api_key: config.apiKey,
        channel_id: config.channelId,
        phone: input.phone,
        amount: String(input.amountMinor / 100),
      }),
      signal: AbortSignal.timeout(30000),
    },
  );
  // Never echo provider bodies: they may contain personal data or credentials.
  if (!response.ok)
    throw new Error(
      "Payment initiation outcome is unknown; do not automatically retry.",
    );
  const result = z
    .object({
      ok: z.union([z.literal(1), z.literal(true)]),
      payment_id: z.number().int().positive(),
      provider: z.object({
        CheckoutRequestID: z.string().min(1),
        ResponseCode: z.literal("0"),
      }),
    })
    .safeParse(await response.json());
  if (!result.success)
    throw new Error(
      "Payment initiation was not confirmed; reconcile before retrying.",
    );
  return {
    paymentId: result.data.payment_id,
    checkoutId: result.data.provider.CheckoutRequestID,
    status: "pending" as const,
  };
}
