import { z } from "zod";

const base = "https://backend.payhero.co.ke/api/v2";
export function payheroConfig(env: { PAYHERO_AUTH_TOKEN?: string; PAYHERO_CHANNEL_ID?: string } = { PAYHERO_AUTH_TOKEN: process.env.PAYHERO_AUTH_TOKEN, PAYHERO_CHANNEL_ID: process.env.PAYHERO_CHANNEL_ID }) {
  const token = (env.PAYHERO_AUTH_TOKEN || "").trim().replace(/^Basic\s+/i, "");
  const channel = (env.PAYHERO_CHANNEL_ID || "").trim();
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(token) || !/^[1-9]\d{0,9}$/.test(channel) || !Number.isSafeInteger(Number(channel))) throw Error("PayHero configuration invalid");
  return { authorization: "Basic " + token, channelId: Number(channel) };
}
type Config = ReturnType<typeof payheroConfig>;
async function request(path: string, config: Config, transport: typeof fetch, body?: object) {
  const response = await transport(base + path, {
    method: body ? "POST" : "GET",
    headers: { Authorization: config.authorization, "Content-Type": "application/json", Accept: "application/json" },
    ...(body ? {body: JSON.stringify(body)} : {}),
    redirect: "error", cache: "no-store", signal: AbortSignal.timeout(25000),
  });
  if (!response.ok) throw Error("PayHero request not confirmed (" + response.status + ")");
  return response.json();
}
export async function checkPayhero(config: Config, transport: typeof fetch = fetch) {
  // Read-only: do not return the merchant's channel list or any secrets.
  const data = await request("/payment_channels", config, transport);
  const list = Array.isArray(data) ? data : data?.payment_channels;
  if (!Array.isArray(list)) return { authenticated: true, channelMatched: false, channelListRecognized: false };
  return { authenticated: true, channelMatched: list.some((c: any) => c && String(c.id) === String(config.channelId) && c.is_active !== false), channelListRecognized: true };
}
export async function initiatePayhero(input: { phone: string; reference: string; amountMinor: number }, config: Config, transport: typeof fetch = fetch) {
  if (!/^254[17]\d{8}$/.test(input.phone) || !/^[A-Za-z0-9-]{1,100}$/.test(input.reference) ||
      !Number.isSafeInteger(input.amountMinor) || input.amountMinor < 100 || input.amountMinor % 100 !== 0) throw Error("Invalid payment request");
  const result = z.object({ success: z.literal(true), status: z.literal("QUEUED"), reference: z.string().min(1).max(200), CheckoutRequestID: z.string().min(1).max(200) }).parse(
    await request("/payments", config, transport, { amount: input.amountMinor / 100, phone_number: "0" + input.phone.slice(3), channel_id: config.channelId, provider: "m-pesa", external_reference: input.reference })
  );
  return { reference: result.reference, checkoutId: result.CheckoutRequestID };
}
export async function verifyPayhero(input: { reference: string; checkoutId: string }, config: Config, transport: typeof fetch = fetch) {
  if (!input.reference || input.reference.length > 200 || !input.checkoutId) throw Error("Missing stored payment reference");
  const result = z.object({ reference: z.string(), provider: z.string(), status: z.enum(["QUEUED","SUCCESS","FAILED"]), success: z.boolean(), CheckoutRequestID: z.string().optional(), provider_reference: z.string().optional(), third_party_reference: z.string().optional() }).parse(
    await request("/transaction-status?reference=" + encodeURIComponent(input.reference), config, transport)
  );
  if (result.reference !== input.reference || result.provider.toLowerCase() !== "m-pesa" || (result.CheckoutRequestID && result.CheckoutRequestID !== input.checkoutId)) throw Error("PayHero reference mismatch");
  if (result.status !== "SUCCESS") return { status: result.status === "FAILED" ? "failed" as const : "pending" as const };
  const receipt = result.provider_reference || result.third_party_reference || "";
  if (!result.success || !/^[A-Z0-9]{8,20}$/.test(receipt) || (result.provider_reference && result.third_party_reference && result.provider_reference !== result.third_party_reference)) throw Error("Payment confirmation requires reconciliation");
  return { status: "provider_confirmed" as const, receipt };
}

// Read-only service wallet diagnostic. Never return account IDs or credentials.
export async function payheroWallet(config: Config, transport: typeof fetch = fetch) {
  const data = z.object({ wallet_type: z.literal("service_wallet"), currency: z.literal("KES"), available_balance: z.number().finite() }).parse(await request("/wallets?wallet_type=service_wallet", config, transport));
  return { balance: data.available_balance, currency: data.currency };
}
