import { paymentBlocker } from "../../../../../lib/payments/lipaharaka";
export const runtime = "nodejs";
// Do not acknowledge or persist unauthenticated events as verified payments.
// Adding an environment variable alone cannot enable automatic approval.
export async function POST() {
  return Response.json(
    { ok: false, error: paymentBlocker },
    {
      status: 503,
      headers: { "Cache-Control": "no-store" },
    },
  );
}
