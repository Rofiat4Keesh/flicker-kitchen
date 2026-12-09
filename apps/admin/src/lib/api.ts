/**
 * Helpers shared by every Admin API route handler: authentication, permission checks,
 * same-origin (CSRF) protection and consistent JSON error responses.
 */
import { NextResponse, type NextRequest } from 'next/server';
import { Prisma } from '@flicker/db';
import { ZodError, z } from 'zod';
import { tokenFrom, TURNSTILE_MESSAGES, verifyTurnstile } from '@flicker/db/turnstile';
import { SESSION_COOKIE } from './config';
import { can, type Permission } from './auth/permissions';
import { getSessionAdmin, type SessionAdmin } from './auth/session';
import { ServiceError } from '../server/errors';

export function jsonError(status: number, error: string, fieldErrors?: Record<string, string[] | undefined>) {
  return NextResponse.json({ error, ...(fieldErrors ? { fieldErrors } : {}) }, { status });
}

/** Rejects state-changing requests that do not come from the admin's own origin. */
export function isSameOrigin(req: NextRequest): boolean {
  const origin = req.headers.get('origin');
  if (!origin) return false;
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    return false;
  }
  const hosts = [req.headers.get('x-forwarded-host'), req.headers.get('host')]
    .filter(Boolean)
    .flatMap((h) => h!.split(',').map((s) => s.trim()));
  return hosts.includes(originHost);
}

/**
 * Client IP for rate limiting. The left-most X-Forwarded-For entries can be forged by the client,
 * so we take the entry added by our own reverse proxy: TRUSTED_PROXY_HOPS from the right (default 1,
 * i.e. one proxy such as Coolify's Traefik in front of the app).
 */
export function clientIp(req: NextRequest): string {
  const hops = Math.max(1, Number(process.env.TRUSTED_PROXY_HOPS) || 1);
  const chain = (req.headers.get('x-forwarded-for') ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  return chain[chain.length - hops] ?? chain[0] ?? req.headers.get('x-real-ip') ?? 'unknown';
}

export function toErrorResponse(err: unknown) {
  if (err instanceof ServiceError) return jsonError(err.status, err.message, err.fieldErrors);
  if (err instanceof ZodError) return jsonError(400, 'Please correct the highlighted fields.', z.flattenError(err).fieldErrors as Record<string, string[]>);
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      const target = (err.meta?.target as string[] | string | undefined) ?? [];
      const fields = Array.isArray(target) ? target : [target];
      return jsonError(409, `That ${fields.join(', ') || 'value'} is already in use.`, Object.fromEntries(fields.map((f) => [f, ['Already in use.']])));
    }
    if (err.code === 'P2025') return jsonError(404, 'Record not found.');
    if (err.code === 'P2003') return jsonError(409, 'This record is linked to other records and cannot be changed this way.');
  }
  if (err instanceof SyntaxError) return jsonError(400, 'Invalid request body.');
  console.error('[admin api] unexpected error', err);
  return jsonError(500, 'Something went wrong. Please try again.');
}

type Handler<C> = (ctx: { req: NextRequest; admin: SessionAdmin; params: C }) => Promise<Response>;

/**
 * Wraps a route handler so it only runs for a signed-in, active admin whose role has `permission`.
 * Non-GET requests must also pass the same-origin check.
 */
export function withAdmin<C = Record<string, never>>(permission: Permission | null, handler: Handler<C>, opts: { allowPendingPasswordChange?: boolean } = {}) {
  return async (req: NextRequest, context: { params: Promise<C> }) => {
    try {
      if (req.method !== 'GET' && req.method !== 'HEAD' && !isSameOrigin(req)) {
        return jsonError(403, 'Cross-origin request rejected.');
      }
      const admin = await getSessionAdmin(req.cookies.get(SESSION_COOKIE)?.value);
      if (!admin) return jsonError(401, 'Your session has expired. Please sign in again.');
      if (admin.mustChangePassword && !opts.allowPendingPasswordChange) {
        return jsonError(403, 'You must change your temporary password before continuing.');
      }
      if (permission && !can(admin.role, permission)) return jsonError(403, 'You do not have permission to do this.');
      const params = context?.params ? await context.params : ({} as C);
      return await handler({ req, admin, params });
    } catch (err) {
      return toErrorResponse(err);
    }
  };
}

export async function readJson(req: NextRequest): Promise<unknown> {
  const type = req.headers.get('content-type') ?? '';
  if (!type.includes('application/json')) throw new ServiceError(415, 'Expected a JSON request body.');
  return req.json();
}

/** Cloudflare Turnstile: refuses the request unless the security check token is valid (when enabled). */
export async function requireTurnstile(req: NextRequest, body: unknown) {
  const r = await verifyTurnstile(tokenFrom(body, req.headers), clientIp(req));
  if (!r.ok) throw new ServiceError(r.reason === 'unavailable' ? 503 : 400, TURNSTILE_MESSAGES[r.reason]);
}
