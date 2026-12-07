import { NextResponse, type NextRequest } from 'next/server';
import { isSameOrigin, jsonError } from '@/lib/api';
import { cookieSecureFor, SESSION_COOKIE } from '@/lib/config';
import { revokeSession, sessionCookieOptions } from '@/lib/auth/session';

export async function POST(req: NextRequest) {
  if (!isSameOrigin(req)) return jsonError(403, 'Cross-origin request rejected.');
  await revokeSession(req.cookies.get(SESSION_COOKIE)?.value);
  const res = NextResponse.json({ data: { signedOut: true } });
  res.cookies.set(SESSION_COOKIE, '', { ...sessionCookieOptions(new Date(0), cookieSecureFor(req)), maxAge: 0 });
  return res;
}
