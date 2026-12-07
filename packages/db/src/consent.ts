/**
 * Cookie-consent definitions shared by the Storefront (banner, API) and the Admin Portal (settings).
 * Pure TypeScript: safe to import in the browser.
 *
 * The visitor's choice is kept in the `fk_consent` cookie (readable by the page, so optional scripts
 * can check it before loading) and every decision is also recorded server-side with a random id only.
 * Format: 1.<consentId>.<consentVersion>.<functional><analytics><marketing>.<decidedAtSec>.<expiresAtSec>
 */
export const CONSENT_COOKIE = 'fk_consent';
export const CONSENT_CATEGORIES = ['functional', 'analytics', 'marketing'] as const;
export type ConsentCategory = (typeof CONSENT_CATEGORIES)[number];
export type ConsentChoices = Record<ConsentCategory, boolean>;
export type ConsentState = ConsentChoices & { consentId: string; consentVersion: number; decidedAt: Date; expiresAt: Date };

export const DEFAULT_COOKIE_SETTINGS = {
  bannerText:
    'We use strictly necessary cookies to run this website, for example to keep your cart and sign you in. With your permission we would also use optional cookies to remember your preferences. We do not use analytics or marketing cookies at the moment, and will ask before we do.',
  necessaryText: 'Needed for the website to work and stay secure, such as your cart, signing in and remembering your cookie choices. These are always on.',
  functionalText: 'Remember choices you make, such as your wishlist on this device, so the website is easier to use.',
  analyticsText: 'Help us understand how visitors use the website so we can improve it. Not currently used; only used if you allow it.',
  marketingText: 'Used to show relevant offers and measure advertising. Not currently used; only used if you allow it.',
  consentDurationDays: 180,
};

const ID_RE = /^[A-Za-z0-9-]{16,64}$/;

export function serializeConsent(s: ConsentState): string {
  const bits = CONSENT_CATEGORIES.map((c) => (s[c] ? '1' : '0')).join('');
  return ['1', s.consentId, s.consentVersion, bits, Math.floor(s.decidedAt.getTime() / 1000), Math.floor(s.expiresAt.getTime() / 1000)].join('.');
}

export function parseConsent(value: string | null | undefined): ConsentState | null {
  if (!value) return null;
  const parts = decodeURIComponent(value).split('.');
  if (parts.length !== 6 || parts[0] !== '1') return null;
  const [, consentId, version, bits, decided, expires] = parts;
  if (!ID_RE.test(consentId) || !/^\d{1,6}$/.test(version) || !/^[01]{3}$/.test(bits) || !/^\d{1,12}$/.test(decided) || !/^\d{1,12}$/.test(expires)) return null;
  return {
    consentId,
    consentVersion: Number(version),
    functional: bits[0] === '1',
    analytics: bits[1] === '1',
    marketing: bits[2] === '1',
    decidedAt: new Date(Number(decided) * 1000),
    expiresAt: new Date(Number(expires) * 1000),
  };
}

/** True when the visitor must be asked (no choice yet, choice expired, or practices changed materially since). */
export function needsConsentPrompt(state: ConsentState | null, currentConsentVersion: number, now = new Date()): boolean {
  return !state || state.expiresAt <= now || state.consentVersion < currentConsentVersion;
}
