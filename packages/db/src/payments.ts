/**
 * MPGS (Mastercard Payment Gateway Services) Hosted Checkout client, shared by the Storefront and
 * the Admin Portal. MPGS is the only payment provider (management decision, December 2026).
 *
 * Test and live mode (live payments approved by the owner, 10 December 2026):
 * - a merchant ID starting with "TEST" is an MPGS test profile: no money moves (testMode = true);
 * - any other merchant ID is a LIVE profile and takes real money. Live mode requires the bank's own
 *   MPGS_GATEWAY_URL (the default test gateway is never used for a live merchant);
 * - the gateway must be a Mastercard gateway host over HTTPS (default: the MPGS test gateway), or a
 *   local mock on 127.0.0.1/localhost for automated tests;
 * - no credentials are stored in the code: they come from MPGS_MERCHANT_ID and MPGS_API_PASSWORD.
 *
 * A payment result is only ever taken from the gateway's own Retrieve Order response, requested by
 * the server. The browser's return parameters and notification bodies are never trusted on their own.
 *
 * Flow: the server creates a checkout session (INITIATE_CHECKOUT) -> the browser opens the MPGS
 * payment page with Checkout.js -> MPGS returns the customer to returnUrl -> the server retrieves the
 * order from MPGS and records the verified result. MPGS can also send a notification, which is checked
 * with the shared notification secret and then verified the same way.
 */
import { runtimeEnv } from './credential-runtime';
import { createHash, timingSafeEqual } from 'node:crypto';

export const DEFAULT_MPGS_GATEWAY = 'https://test-gateway.mastercard.com';
export const DEFAULT_MPGS_API_VERSION = '100';

export type MpgsConfig = {
  enabled: true;
  provider: 'MPGS';
  testMode: boolean;
  gatewayUrl: string;
  merchantId: string;
  apiPassword: string;
  apiVersion: string;
  merchantName: string;
  notificationSecret: string | null;
};
export type PaymentConfig = MpgsConfig | { enabled: false; reason: 'NOT_CONFIGURED' | 'LIVE_MERCHANT_REFUSED' | 'INVALID_CONFIG'; detail?: string };

type Env = Record<string, string | undefined>;

function gatewayAllowed(raw: string) {
  let u: URL;
  try { u = new URL(raw); } catch { return false; }
  if (u.username || u.password || u.search || u.hash || (u.pathname !== '/' && u.pathname !== '')) return false;
  if (u.protocol === 'https:') return u.hostname === 'mastercard.com' || u.hostname.endsWith('.mastercard.com');
  // Plain HTTP only for a local mock gateway used by the automated tests.
  return u.protocol === 'http:' && (u.hostname === '127.0.0.1' || u.hostname === 'localhost');
}

export function paymentConfig(env: Env = runtimeEnv()): PaymentConfig {
  const merchantId = (env.MPGS_MERCHANT_ID ?? '').trim();
  const apiPassword = (env.MPGS_API_PASSWORD ?? '').trim();
  if (!merchantId || !apiPassword) return { enabled: false, reason: 'NOT_CONFIGURED' };
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(merchantId)) return { enabled: false, reason: 'INVALID_CONFIG', detail: 'The merchant ID is not a valid MPGS merchant ID.' };
  const testMode = /^TEST/i.test(merchantId);
  const gatewayRaw = (env.MPGS_GATEWAY_URL ?? '').trim();
  if (!testMode && !gatewayRaw) return { enabled: false, reason: 'INVALID_CONFIG', detail: "A live merchant ID needs MPGS_GATEWAY_URL: your bank's https://….gateway.mastercard.com address." };
  const gatewayUrl = (gatewayRaw || DEFAULT_MPGS_GATEWAY).replace(/\/+$/, '');
  if (!gatewayAllowed(gatewayUrl)) return { enabled: false, reason: 'INVALID_CONFIG', detail: 'MPGS_GATEWAY_URL must be a Mastercard gateway address (https://….mastercard.com).' };
  const apiVersion = (env.MPGS_API_VERSION || DEFAULT_MPGS_API_VERSION).trim();
  if (!/^\d{2,3}$/.test(apiVersion)) return { enabled: false, reason: 'INVALID_CONFIG', detail: 'MPGS_API_VERSION must be a number such as 100.' };
  const merchantName = (env.MPGS_MERCHANT_NAME || 'Flicker Kitchen Synergy Ltd').trim().slice(0, 40);
  const notificationSecret = (env.MPGS_NOTIFICATION_SECRET ?? '').trim() || null;
  return { enabled: true, provider: 'MPGS', testMode, gatewayUrl, merchantId, apiPassword, apiVersion, merchantName, notificationSecret };
}

export const PAYMENT_DISABLED_TEXT: Record<string, string> = {
  NOT_CONFIGURED: 'Online payment is not set up yet (no MPGS merchant credentials).',
  LIVE_MERCHANT_REFUSED: 'A non-test MPGS merchant ID was found and refused: live payments are not approved.',
  INVALID_CONFIG: 'The MPGS settings are not valid.',
};

/** Whether staff may dispatch parcels for an order paid in test mode (staging/demo only). */
export function testDispatchAllowed(env: Env = process.env) {
  return env.PAYMENTS_ALLOW_TEST_DISPATCH === 'true';
}

/**
 * Dispatch rule: parcels may only leave once a payment has been verified with the gateway.
 * A test-mode payment moves no money, so it does not unlock dispatch unless
 * PAYMENTS_ALLOW_TEST_DISPATCH=true (for staging only).
 */
export function dispatchBlockReason(order: { paymentStatus: string; paymentTestMode: boolean }, env: Env = process.env): string | null {
  if (order.paymentStatus !== 'SUCCESSFUL') return "Parcels can only be dispatched after the order's payment is confirmed.";
  if (order.paymentTestMode && !testDispatchAllowed(env)) return 'This order was paid in test mode (no money was received), so it cannot be dispatched.';
  return null;
}

export class MpgsError extends Error {
  constructor(public httpStatus: number, message: string, public gatewayCause?: string) { super(message); }
}

type Fetch = typeof fetch;

/** Calls the MPGS REST API (merchant authentication: "merchant.<id>" + API password). */
async function mpgs<T>(cfg: MpgsConfig, method: 'GET' | 'POST', path: string, body?: unknown, f: Fetch = fetch): Promise<T> {
  const auth = Buffer.from(`merchant.${cfg.merchantId}:${cfg.apiPassword}`).toString('base64');
  const res = await f(`${cfg.gatewayUrl}/api/rest/version/${cfg.apiVersion}/merchant/${encodeURIComponent(cfg.merchantId)}${path}`, {
    method,
    headers: { authorization: `Basic ${auth}`, accept: 'application/json', ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15_000),
  });
  const json = (await res.json().catch(() => null)) as { result?: string; error?: { cause?: string; explanation?: string } } | null;
  if (!res.ok || !json || json.result === 'ERROR') {
    throw new MpgsError(res.status, json?.error?.explanation ?? `MPGS responded with ${res.status}`, json?.error?.cause);
  }
  return json as T;
}

/** MPGS order IDs: 1–40 characters (letters, digits, "-" and "_" are used here). */
export function validOrderId(id: string) {
  return /^[A-Za-z0-9_-]{1,40}$/.test(id);
}

export type CheckoutSession = { sessionId: string; successIndicator: string | null };

/** INITIATE_CHECKOUT: creates a Hosted Checkout session for a purchase. Called from the server only. */
export async function initiateCheckout(
  cfg: MpgsConfig,
  input: { orderId: string; amountMinor: number; description: string; returnUrl: string },
  f?: Fetch,
): Promise<CheckoutSession> {
  if (!validOrderId(input.orderId)) throw new MpgsError(400, 'Invalid order reference.');
  const res = await mpgs<{ session?: { id?: string }; successIndicator?: string }>(cfg, 'POST', '/session', {
    apiOperation: 'INITIATE_CHECKOUT',
    interaction: { operation: 'PURCHASE', returnUrl: input.returnUrl, merchant: { name: cfg.merchantName } },
    order: { id: input.orderId, amount: toMajor(input.amountMinor), currency: 'NGN', description: input.description.slice(0, 127) },
  }, f);
  const sessionId = res.session?.id;
  if (!sessionId || !/^[A-Za-z0-9_-]{1,64}$/.test(sessionId)) throw new MpgsError(502, 'MPGS did not return a checkout session.');
  return { sessionId, successIndicator: typeof res.successIndicator === 'string' ? res.successIndicator : null };
}

export type MpgsOrder = {
  id?: string;
  result?: string;
  status?: string;
  amount?: number;
  currency?: string;
  totalCapturedAmount?: number;
  transaction?: { result?: string; response?: { gatewayCode?: string }; sourceOfFunds?: { type?: string } }[];
};

/** Retrieve Order: the authoritative payment result for an order ID. */
/**
 * "Test connection": asks MPGS for an order that cannot exist. Valid merchant credentials get an
 * "order not found" style error back; wrong credentials get HTTP 401/403. No payment is created.
 */
export async function verifyMpgsCredentials(cfg: MpgsConfig, f: Fetch = fetch): Promise<{ ok: boolean; message: string }> {
  const url = `${cfg.gatewayUrl}/api/rest/version/${cfg.apiVersion}/merchant/${encodeURIComponent(cfg.merchantId)}/order/fk-connection-check-${Date.now()}`;
  let res: Response;
  try {
    res = await f(url, { headers: { Authorization: `Basic ${Buffer.from(`merchant.${cfg.merchantId}:${cfg.apiPassword}`).toString('base64')}`, Accept: 'application/json' }, signal: AbortSignal.timeout(15_000) });
  } catch (e) {
    return { ok: false, message: `MPGS could not be reached: ${e instanceof Error ? e.message : 'network error'}.` };
  }
  const body = (await res.json().catch(() => null)) as { result?: string; error?: { cause?: string; explanation?: string } } | null;
  if (res.status === 401 || res.status === 403) return { ok: false, message: `MPGS refused the merchant ID or API password (HTTP ${res.status}${body?.error?.explanation ? `: ${body.error.explanation}` : ''}).` };
  if (!body) return { ok: false, message: `MPGS returned an unexpected response (HTTP ${res.status}).` };
  if (res.ok || body.error?.cause === 'INVALID_REQUEST') return { ok: true, message: `MPGS accepted the test merchant credentials (gateway answered: ${body.error?.explanation ?? body.result ?? 'OK'}).` };
  return { ok: false, message: `MPGS answered HTTP ${res.status}: ${body.error?.cause ?? 'error'}${body.error?.explanation ? ` – ${body.error.explanation}` : ''}.` };
}

export function retrieveOrder(cfg: MpgsConfig, orderId: string, f?: Fetch) {
  if (!validOrderId(orderId)) throw new MpgsError(400, 'Invalid order reference.');
  return mpgs<MpgsOrder>(cfg, 'GET', `/order/${encodeURIComponent(orderId)}`, undefined, f);
}

const FAILED_STATUSES = new Set(['FAILED', 'CANCELLED', 'AUTHENTICATION_UNSUCCESSFUL']);

/**
 * Decides what a retrieved MPGS order means for our order. Paid only when MPGS reports the order
 * CAPTURED for exactly the amount and currency we asked for, under our order ID.
 */
export function mpgsOutcome(o: MpgsOrder, expected: { orderId: string; amountMinor: number }): 'PAID' | 'FAILED' | 'PENDING' | 'MISMATCH' {
  if (o.status === 'CAPTURED') {
    const captured = typeof o.totalCapturedAmount === 'number' ? o.totalCapturedAmount : o.amount;
    const ok = o.id === expected.orderId && o.currency === 'NGN' && typeof o.amount === 'number' && Math.round(o.amount * 100) === expected.amountMinor
      && typeof captured === 'number' && Math.round(captured * 100) === expected.amountMinor;
    return ok ? 'PAID' : 'MISMATCH';
  }
  if ((o.status && FAILED_STATUSES.has(o.status)) || o.result === 'FAILURE') return 'FAILED';
  return 'PENDING';
}

/** Address of the MPGS Checkout.js library on the configured gateway. */
export function checkoutScriptUrl(cfg: MpgsConfig) {
  return `${cfg.gatewayUrl}/static/checkout/checkout.min.js`;
}

/** MPGS notifications carry the merchant's notification secret in a header; compared in constant time. */
export function validNotificationSecret(secret: string | null, header: string | null) {
  if (!secret || !header) return false;
  const a = createHash('sha256').update(secret).digest();
  const b = createHash('sha256').update(header).digest();
  return timingSafeEqual(a, b);
}

/** Naira (Decimal string or number) to kobo, exactly. */
export function toKobo(amount: string | number | { toString(): string }) {
  const s = typeof amount === 'number' ? amount.toFixed(2) : amount.toString();
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(s.trim());
  if (!m) throw new Error(`Invalid amount: ${s}`);
  return Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
}

/** Kobo to the decimal string MPGS expects, e.g. 1650000 -> "16500.00". */
export function toMajor(kobo: number) {
  if (!Number.isInteger(kobo) || kobo < 0) throw new Error(`Invalid amount: ${kobo}`);
  return `${Math.floor(kobo / 100)}.${String(kobo % 100).padStart(2, '0')}`;
}
