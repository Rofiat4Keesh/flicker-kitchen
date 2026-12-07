import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { prisma } from '@flicker/db';
import { CONSENT_COOKIE, needsConsentPrompt, parseConsent, serializeConsent } from '@flicker/db/consent';
import { clientIp, isSecureRequest, jsonError, RateLimiter, readJson, route } from '@/lib/http';
import { cookieSettings } from '@/lib/policies';

export const dynamic = 'force-dynamic';

const limiter = new RateLimiter(30, 10 * 60 * 1000);

const input = z.object({
  action: z.enum(['ACCEPT_ALL', 'REJECT_NON_ESSENTIAL', 'CUSTOM', 'WITHDRAW']),
  functional: z.boolean().optional(),
  analytics: z.boolean().optional(),
  marketing: z.boolean().optional(),
});

function view(state: ReturnType<typeof parseConsent>) {
  return state && { functional: state.functional, analytics: state.analytics, marketing: state.marketing, decidedAt: state.decidedAt.toISOString(), expiresAt: state.expiresAt.toISOString(), consentVersion: state.consentVersion };
}

/** Banner texts, the visitor's current choice and whether they must be asked. */
export const GET = route(async () => {
  const settings = await cookieSettings();
  const state = parseConsent((await cookies()).get(CONSENT_COOKIE)?.value);
  return NextResponse.json({ data: { settings, current: view(state), needsPrompt: needsConsentPrompt(state, settings.consentVersion) } }, { headers: { 'Cache-Control': 'no-store' } });
});

/** Records a decision. Accept all / reject / withdraw / choose categories. Strictly necessary cookies are always on. */
export const POST = route(async (req) => {
  const ip = clientIp(req);
  if (limiter.blockedFor(ip)) return jsonError(429, 'Too many requests. Please try again shortly.');
  limiter.hit(ip);
  const body = input.parse(await readJson(req));
  const settings = await cookieSettings();
  const previous = parseConsent((await cookies()).get(CONSENT_COOKIE)?.value);
  const all = body.action === 'ACCEPT_ALL';
  const none = body.action === 'REJECT_NON_ESSENTIAL' || body.action === 'WITHDRAW';
  const choices = {
    functional: all || (!none && Boolean(body.functional)),
    analytics: all || (!none && Boolean(body.analytics)),
    marketing: all || (!none && Boolean(body.marketing)),
  };
  const now = new Date();
  const expiresAt = new Date(now.getTime() + settings.consentDurationDays * 86400_000);
  const consentId = previous?.consentId ?? randomUUID();
  await prisma.cookieConsent.create({ data: { consentId, action: body.action, ...choices, consentVersion: settings.consentVersion, expiresAt } });
  const state = { consentId, consentVersion: settings.consentVersion, ...choices, decidedAt: now, expiresAt };
  const res = NextResponse.json({ data: { current: view(state), needsPrompt: false } });
  // Not httpOnly on purpose: the page reads it to decide whether optional scripts may load. It holds no personal data.
  res.cookies.set(CONSENT_COOKIE, serializeConsent(state), { path: '/', sameSite: 'lax', secure: isSecureRequest(req), maxAge: settings.consentDurationDays * 86400 });
  return res;
});
