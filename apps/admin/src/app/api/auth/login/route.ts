import { NextResponse, type NextRequest } from 'next/server';
import { clientIp, isSameOrigin, jsonError, requireTurnstile, toErrorResponse } from '@/lib/api';
import { cookieSecureFor, SESSION_COOKIE } from '@/lib/config';
import { sessionCookieOptions } from '@/lib/auth/session';
import { loginInput } from '@/lib/validation';
import { login } from '@/server/auth';
import { ServiceError } from '@/server/errors';

export async function POST(req: NextRequest) {
  if (!isSameOrigin(req)) return jsonError(403, 'Cross-origin request rejected.');
  try {
    const raw = await req.json();
    await requireTurnstile(req, raw);
    const body = loginInput.parse(raw);
    const result = await login(body.email, body.password, { ipAddress: clientIp(req), userAgent: req.headers.get('user-agent') });
    const res = NextResponse.json({ data: result.user });
    res.cookies.set(SESSION_COOKIE, result.token, sessionCookieOptions(result.expiresAt, cookieSecureFor(req)));
    return res;
  } catch (err) {
    const res = toErrorResponse(err);
    const retryAfter = (err as ServiceError & { retryAfter?: number }).retryAfter;
    if (retryAfter) res.headers.set('Retry-After', String(retryAfter));
    return res;
  }
}
