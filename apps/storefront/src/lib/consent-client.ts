'use client';
import { CONSENT_COOKIE, parseConsent, type ConsentCategory } from '@flicker/db/consent';

export const CONSENT_CHANGED = 'fk:consent-changed';
export const OPEN_COOKIE_SETTINGS = 'fk:open-cookie-settings';

export function readConsent() {
  if (typeof document === 'undefined') return null;
  const raw = document.cookie.split('; ').find((c) => c.startsWith(`${CONSENT_COOKIE}=`))?.slice(CONSENT_COOKIE.length + 1);
  const state = parseConsent(raw);
  return state && state.expiresAt > new Date() ? state : null;
}

/**
 * Use before loading any optional script or storing optional data. Non-essential categories are
 * off until the visitor allows them. (No analytics or marketing tools are installed at present.)
 */
export function hasConsent(category: ConsentCategory): boolean {
  return readConsent()?.[category] === true;
}

export function openCookieSettings() {
  window.dispatchEvent(new Event(OPEN_COOKIE_SETTINGS));
}
