'use client';
import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Cloudflare Turnstile widget. Fetches the public site key at runtime (so a key change needs no rebuild);
 * renders nothing when Turnstile is not configured. Tokens are single-use: call reset() after each submit.
 */
type TurnstileApi = {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  reset: (id?: string) => void;
  remove: (id?: string) => void;
};
declare global {
  interface Window { turnstile?: TurnstileApi }
}

const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

/**
 * Plain-language meaning of a Cloudflare Turnstile client error code (developers.cloudflare.com/turnstile/
 * troubleshooting/client-side-errors/error-codes). The code itself is always shown so staff can act on it.
 */
export function turnstileErrorMessage(code: string): string {
  const c = String(code);
  if (c === '110100' || c === '110110' || c === '400020') return 'This site\u2019s Turnstile site key is not valid. The site owner must check TURNSTILE_SITE_KEY.';
  if (c === '110200') return 'This web address is not allowed for this site\u2019s Turnstile key. The site owner must add it under Cloudflare \u2192 Turnstile \u2192 Hostname management.';
  if (c === '400070') return 'This site\u2019s Turnstile key is disabled in Cloudflare.';
  if (c === '200500') return 'The security check could not load from challenges.cloudflare.com. Check your connection, VPN or content blocker, then reload.';
  if (c === '200100' || c === '110600') return 'The security check timed out. Check your device\u2019s date and time, then reload.';
  return 'The security check could not be completed. Reload the page, or try another browser or network.';
}
let siteKeyPromise: Promise<string | null> | null = null;
let scriptPromise: Promise<void> | null = null;

function loadSiteKey() {
  siteKeyPromise ??= fetch('/admin/api/auth/turnstile', { cache: 'no-store' })
    .then((r) => r.json())
    .then((b) => (typeof b?.data?.siteKey === 'string' ? b.data.siteKey : null))
    .catch(() => null);
  return siteKeyPromise;
}

function loadScript() {
  scriptPromise ??= new Promise<void>((resolve, reject) => {
    if (window.turnstile) return resolve();
    const s = document.createElement('script');
    s.src = SCRIPT;
    s.async = true;
    s.defer = true;
    s.onload = () => resolve();
    s.onerror = () => { scriptPromise = null; reject(new Error('Turnstile failed to load')); };
    document.head.appendChild(s);
  });
  return scriptPromise;
}

export function useTurnstile(action: string) {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  // Callback ref: the form may mount its container after this hook first runs (e.g. once data loads).
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  const widgetId = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadSiteKey().then(async (siteKey) => {
      if (cancelled) return;
      setEnabled(Boolean(siteKey));
      if (!siteKey) return;
      try {
        await loadScript();
      } catch {
        if (!cancelled) setFailed(true);
        return;
      }
      if (cancelled || !box || !window.turnstile || widgetId.current) return;
      widgetId.current = window.turnstile.render(box, {
        sitekey: siteKey,
        action,
        theme: 'light',
        callback: (t: string) => { setErrorCode(null); setToken(t); },
        'expired-callback': () => setToken(null),
        // Returning true tells Turnstile the error is handled; the code is shown so it can be acted on.
        'error-callback': (code: string | number) => {
          setToken(null);
          setErrorCode(String(code));
          console.warn(`[turnstile] Cloudflare error ${code}`);
          return true;
        },
      });
    });
    return () => {
      cancelled = true;
      if (widgetId.current && window.turnstile) window.turnstile.remove(widgetId.current);
      widgetId.current = null;
    };
  }, [action, box]);

  const reset = useCallback(() => {
    setToken(null);
    if (widgetId.current && window.turnstile) window.turnstile.reset(widgetId.current);
  }, []);

  // The container is always mounted so the widget can render into it as soon as the key arrives.
  const widget = (
    <div className={enabled ? 'min-h-[65px]' : 'hidden'}>
      <div ref={setBox} data-testid="turnstile" />
      {failed && <p className="mt-1 text-xs text-red-700">The security check could not load. Check your connection or disable content blockers, then reload.</p>}
      {!failed && errorCode && <p className="mt-1 text-xs text-red-700" role="alert" data-testid="turnstile-error">{turnstileErrorMessage(errorCode)} (Cloudflare error {errorCode})</p>}
    </div>
  );

  /** True when the form may be submitted (Turnstile off, or a token is ready). */
  const ready = enabled === false || (enabled === true && !!token);
  return { widget, token, reset, ready, enabled };
}
