/** Small helpers shared by the Storefront's API route handlers. */
import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { tokenFrom, TURNSTILE_MESSAGES, verifyTurnstile } from '@flicker/db/turnstile';

export class HttpError extends Error {
  constructor(public status: number, message: string, public fieldErrors?: Record<string, string[] | undefined>) {
    super(message);
  }
}

export function jsonError(status: number, error: string, fieldErrors?: Record<string, string[] | undefined>) {
  return NextResponse.json({ error, ...(fieldErrors ? { fieldErrors } : {}) }, { status });
}

/** Rejects state-changing requests that do not come from this site (CSRF protection). */
export function isSameOrigin(req: Request): boolean {
  const origin = req.headers.get('origin');
  if (!origin) return false;
  let host: string;
  try {
    host = new URL(origin).host;
  } catch {
    return false;
  }
  const hosts = [req.headers.get('x-forwarded-host'), req.headers.get('host')].filter(Boolean).flatMap((h) => h!.split(',').map((s) => s.trim()));
  return hosts.includes(host);
}

export function clientIp(req: Request): string {
  const hops = Math.max(1, Number(process.env.TRUSTED_PROXY_HOPS) || 1);
  const chain = (req.headers.get('x-forwarded-for') ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  return chain[chain.length - hops] ?? chain[0] ?? req.headers.get('x-real-ip') ?? 'unknown';
}

/** Secure cookies on HTTPS; plain http:// preview hosts would otherwise drop them. */
export function isSecureRequest(req: Request): boolean {
  if (process.env.COOKIE_SECURE === 'true') return true;
  if (process.env.COOKIE_SECURE === 'false') return false;
  const fwd = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase();
  if (fwd) return fwd === 'https';
  return new URL(req.url).protocol === 'https:';
}

export async function readJson(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    throw new HttpError(400, 'Invalid request body.');
  }
}

export function toErrorResponse(err: unknown) {
  if (err instanceof HttpError) return jsonError(err.status, err.message, err.fieldErrors);
  if (err instanceof ZodError) {
    // Field errors keyed by full path, e.g. "address.city", so nested form fields can show their own message.
    const fieldErrors: Record<string, string[]> = {};
    for (const issue of err.issues) {
      const key = issue.path.map(String).join('.') || 'form';
      (fieldErrors[key] ??= []).push(issue.message);
    }
    return jsonError(400, 'Please correct the highlighted fields.', fieldErrors);
  }
  console.error('[storefront api] unexpected error', err instanceof Error ? err.message : err);
  return jsonError(500, 'Something went wrong. Please try again.');
}

/** Wraps a handler: same-origin check for non-GET requests and consistent error responses. */
export function route<C = unknown>(handler: (req: Request, ctx: C) => Promise<Response>) {
  return async (req: Request, ctx: C) => {
    try {
      if (req.method !== 'GET' && req.method !== 'HEAD' && !isSameOrigin(req)) return jsonError(403, 'Cross-origin request rejected.');
      return await handler(req, ctx);
    } catch (err) {
      return toErrorResponse(err);
    }
  };
}

/** Fixed-window in-memory limiter (per process). */
export class RateLimiter {
  private hits = new Map<string, { count: number; resetAt: number }>();
  constructor(private max: number, private windowMs: number) {}
  blockedFor(key: string): number {
    const e = this.hits.get(key);
    if (!e || e.resetAt <= Date.now()) return 0;
    return e.count >= this.max ? Math.ceil((e.resetAt - Date.now()) / 1000) : 0;
  }
  hit(key: string) {
    const now = Date.now();
    const e = this.hits.get(key);
    if (!e || e.resetAt <= now) this.hits.set(key, { count: 1, resetAt: now + this.windowMs });
    else e.count++;
    if (this.hits.size > 10_000) for (const [k, v] of this.hits) if (v.resetAt <= now) this.hits.delete(k);
  }
  reset(key: string) {
    this.hits.delete(key);
  }
}

/** Cloudflare Turnstile: refuses the request unless the security check token is valid (when enabled). */
export async function requireTurnstile(req: Request, body: unknown) {
  const r = await verifyTurnstile(tokenFrom(body, req.headers), clientIp(req));
  if (!r.ok) throw new HttpError(r.reason === 'unavailable' ? 503 : 400, TURNSTILE_MESSAGES[r.reason]);
}
