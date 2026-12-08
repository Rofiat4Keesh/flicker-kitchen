/**
 * Paystack (sandbox) client shared by the Storefront and the Admin Portal.
 *
 * Only TEST secret keys (sk_test_…) are accepted: live payments stay disabled until management
 * approves them, so a live key is refused and payments remain off. Payment results are only ever
 * taken from Paystack's own verify endpoint, called from the server, never from the browser or
 * from an unverified webhook body.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';

export type PaymentConfig =
  | { enabled: true; provider: 'PAYSTACK'; testMode: true; baseUrl: string; secretKey: string }
  | { enabled: false; reason: 'NOT_CONFIGURED' | 'LIVE_KEY_REFUSED' | 'INVALID_KEY' };

export function paymentConfig(env: Record<string, string | undefined> = process.env): PaymentConfig {
  const key = (env.PAYSTACK_SECRET_KEY ?? '').trim();
  if (!key) return { enabled: false, reason: 'NOT_CONFIGURED' };
  if (key.startsWith('sk_live_')) return { enabled: false, reason: 'LIVE_KEY_REFUSED' };
  if (!/^sk_test_[A-Za-z0-9_]+$/.test(key)) return { enabled: false, reason: 'INVALID_KEY' };
  const baseUrl = (env.PAYSTACK_BASE_URL || 'https://api.paystack.co').replace(/\/+$/, '');
  return { enabled: true, provider: 'PAYSTACK', testMode: true, baseUrl, secretKey: key };
}

export const PAYMENT_DISABLED_TEXT: Record<string, string> = {
  NOT_CONFIGURED: 'Online payment is not set up yet (no Paystack test key).',
  LIVE_KEY_REFUSED: 'A live Paystack key was found and refused: live payments are not approved.',
  INVALID_KEY: 'The Paystack key is not a valid test key.',
};

/** Whether staff may dispatch parcels for an order paid in test mode (staging/demo only). */
export function testDispatchAllowed(env: Record<string, string | undefined> = process.env) {
  return env.PAYMENTS_ALLOW_TEST_DISPATCH === 'true';
}

/**
 * Dispatch rule: parcels may only leave once a payment has been verified with the provider.
 * A sandbox (test) payment moves no money, so it does not unlock dispatch unless
 * PAYMENTS_ALLOW_TEST_DISPATCH=true (for staging only).
 */
export function dispatchBlockReason(order: { paymentStatus: string; paymentTestMode: boolean }, env: Record<string, string | undefined> = process.env): string | null {
  if (order.paymentStatus !== 'SUCCESSFUL') return "Parcels can only be dispatched after the order's payment is confirmed.";
  if (order.paymentTestMode && !testDispatchAllowed(env)) return 'This order was paid in Paystack test mode (no money was received), so it cannot be dispatched.';
  return null;
}

type Fetch = typeof fetch;

async function paystack<T>(cfg: Extract<PaymentConfig, { enabled: true }>, path: string, init: RequestInit = {}, f: Fetch = fetch): Promise<T> {
  const res = await f(`${cfg.baseUrl}${path}`, {
    ...init,
    headers: { authorization: `Bearer ${cfg.secretKey}`, 'content-type': 'application/json', accept: 'application/json', ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(15_000),
  });
  const body = (await res.json().catch(() => null)) as { status?: boolean; message?: string; data?: unknown } | null;
  if (!res.ok || !body?.status) throw new PaystackError(res.status, body?.message ?? `Paystack responded with ${res.status}`);
  return body.data as T;
}

export class PaystackError extends Error {
  constructor(public httpStatus: number, message: string) { super(message); }
}

export async function initializeTransaction(
  cfg: Extract<PaymentConfig, { enabled: true }>,
  input: { email: string; amountMinor: number; reference: string; callbackUrl: string; orderNumber: string },
  f?: Fetch,
) {
  return paystack<{ authorization_url: string; access_code: string; reference: string }>(cfg, '/transaction/initialize', {
    method: 'POST',
    body: JSON.stringify({
      email: input.email, amount: input.amountMinor, currency: 'NGN', reference: input.reference,
      callback_url: input.callbackUrl, metadata: { orderNumber: input.orderNumber },
    }),
  }, f);
}

export type VerifiedTransaction = { status: string; reference: string; amount: number; currency: string; domain?: string; channel?: string; gateway_response?: string; paid_at?: string | null };

export async function verifyTransaction(cfg: Extract<PaymentConfig, { enabled: true }>, reference: string, f?: Fetch) {
  return paystack<VerifiedTransaction>(cfg, `/transaction/verify/${encodeURIComponent(reference)}`, { method: 'GET' }, f);
}

/** Paystack signs webhooks with HMAC-SHA512 of the raw body using the secret key. */
export function validWebhookSignature(secretKey: string, rawBody: string, signature: string | null) {
  if (!signature || !/^[a-f0-9]{128}$/i.test(signature)) return false;
  const expected = createHmac('sha512', secretKey).update(rawBody).digest('hex');
  return timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(signature.toLowerCase(), 'hex'));
}

/** Naira (Decimal string or number) to kobo, exactly. */
export function toKobo(amount: string | number | { toString(): string }) {
  const s = typeof amount === 'number' ? amount.toFixed(2) : amount.toString();
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(s.trim());
  if (!m) throw new Error(`Invalid amount: ${s}`);
  return Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
}
