'use client';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { CONSENT_CHANGED, OPEN_COOKIE_SETTINGS } from '@/lib/consent-client';

type Settings = { bannerText: string; necessaryText: string; functionalText: string; analyticsText: string; marketingText: string; consentDurationDays: number; consentVersion: number };
type Current = { functional: boolean; analytics: boolean; marketing: boolean; decidedAt: string; expiresAt: string } | null;
type Action = 'ACCEPT_ALL' | 'REJECT_NON_ESSENTIAL' | 'CUSTOM' | 'WITHDRAW';

const btn = 'inline-flex min-h-11 items-center justify-center rounded-full px-4 text-sm sm:px-5 font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-flicker-orange disabled:opacity-60';

/**
 * First-visit banner and preferences dialog. Closing or ignoring the banner is not consent: nothing
 * optional is enabled until the visitor chooses. Every choice is recorded on the server.
 */
export default function CookieConsent() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [current, setCurrent] = useState<Current>(null);
  const [showBanner, setShowBanner] = useState(false);
  const [choices, setChoices] = useState({ functional: false, analytics: false, marketing: false });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/consent', { credentials: 'same-origin', cache: 'no-store' });
      if (!res.ok) return;
      const { data } = await res.json();
      setSettings(data.settings);
      setCurrent(data.current);
      setShowBanner(data.needsPrompt);
      if (data.current && !data.needsPrompt) setChoices({ functional: data.current.functional, analytics: data.current.analytics, marketing: data.current.marketing });
    } catch { /* offline: show nothing; optional cookies stay off */ }
  }, []);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!message?.ok) return;
    const t = setTimeout(() => setMessage(null), 4000);
    return () => clearTimeout(t);
  }, [message]);

  useEffect(() => {
    const open = () => { setMessage(null); if (!dialog.current?.open) dialog.current?.showModal(); };
    window.addEventListener(OPEN_COOKIE_SETTINGS, open);
    return () => window.removeEventListener(OPEN_COOKIE_SETTINGS, open);
  }, []);

  async function save(action: Action) {
    setBusy(true); setMessage(null);
    try {
      const res = await fetch('/api/consent', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...choices }) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) { setMessage({ ok: false, text: body.error ?? 'Could not save your choice. Please try again.' }); return; }
      const c = body.data.current;
      setCurrent(c);
      setChoices({ functional: c.functional, analytics: c.analytics, marketing: c.marketing });
      setShowBanner(false);
      window.dispatchEvent(new Event(CONSENT_CHANGED));
      // Rejecting optional cookies just closes the banner (no confirmation pop-up).
      const text = action === 'ACCEPT_ALL' ? 'All cookies accepted.' : action === 'REJECT_NON_ESSENTIAL' ? null : action === 'WITHDRAW' ? 'Consent withdrawn.' : 'Your cookie preferences have been saved.';
      setMessage(text ? { ok: true, text } : null);
      dialog.current?.close();
    } catch {
      setMessage({ ok: false, text: 'Network error. Your choice was not saved.' });
    } finally {
      setBusy(false);
    }
  }

  if (!settings) return null;

  const categories: { key: 'functional' | 'analytics' | 'marketing'; title: string; text: string }[] = [
    { key: 'functional', title: 'Functional', text: settings.functionalText },
    { key: 'analytics', title: 'Analytics', text: settings.analyticsText },
    { key: 'marketing', title: 'Marketing', text: settings.marketingText },
  ];
  const hasOptional = current && (current.functional || current.analytics || current.marketing);

  return (
    <>
      {showBanner && (
        <section role="region" aria-label="Cookie consent" className="fixed inset-x-0 bottom-0 z-50 border-t border-flicker-grey bg-white/95 px-4 py-4 shadow-[0_-8px_30px_rgba(15,45,58,.12)] backdrop-blur sm:px-6">
          <div className="mx-auto flex max-w-7xl flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-3xl text-[13px] leading-5 text-stone-700 sm:text-sm sm:leading-6">
              <h2 className="font-heading text-base font-semibold text-flicker-indigo">Your cookie choices</h2>
              <p className="mt-1">{settings.bannerText} <Link href="/policies/cookies" className="font-semibold text-flicker-indigo underline">Cookie Policy</Link></p>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
              <button type="button" disabled={busy} className={`${btn} bg-flicker-orange text-flicker-indigo hover:bg-[#ff8c26]`} onClick={() => save('ACCEPT_ALL')}>Accept all</button>
              <button type="button" disabled={busy} className={`${btn} bg-flicker-indigo text-white hover:bg-flicker-indigo-dark`} onClick={() => save('REJECT_NON_ESSENTIAL')}>Reject non-essential</button>
              <button type="button" disabled={busy} className={`${btn} border border-flicker-indigo text-flicker-indigo hover:bg-flicker-cream`} onClick={() => { setMessage(null); dialog.current?.showModal(); }} style={{ gridColumn: '1 / -1' }}>Manage preferences</button>
            </div>
          </div>
          {message && !message.ok && <p role="alert" className="mx-auto mt-2 max-w-7xl text-sm font-medium text-[#9a4528]">{message.text}</p>}
        </section>
      )}
      <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex justify-center px-4">
        {message?.ok && <p className="rounded-full bg-flicker-indigo px-5 py-2.5 text-sm text-white shadow-lg">{message.text}</p>}
      </div>

      <dialog ref={dialog} aria-labelledby="cookie-prefs-title" className="w-[min(36rem,calc(100vw-2rem))] rounded-2xl p-0 shadow-2xl backdrop:bg-flicker-indigo/50">
        <form method="dialog" className="max-h-[85vh] overflow-y-auto p-6" onSubmit={(e) => e.preventDefault()}>
          <div className="flex items-start justify-between gap-4">
            <h2 id="cookie-prefs-title" className="font-heading text-xl font-semibold text-flicker-indigo">Cookie preferences</h2>
            <button type="button" className="rounded-full px-3 py-1 text-sm text-stone-600 hover:bg-stone-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-flicker-orange" onClick={() => dialog.current?.close()}>Close</button>
          </div>
          <p className="mt-2 text-sm text-stone-600">Choose which optional cookies we may use. You can change this at any time from <strong>Cookie settings</strong> at the bottom of every page. Read our <Link href="/policies/cookies" className="font-semibold text-flicker-indigo underline">Cookie Policy</Link>.</p>
          {current && <p className="mt-2 text-xs text-stone-500">Last saved {new Date(current.decidedAt).toLocaleString('en-GB')}. Asked again after {new Date(current.expiresAt).toLocaleDateString('en-GB')}.</p>}

          <fieldset className="mt-5 space-y-3">
            <legend className="sr-only">Cookie categories</legend>
            <div className="rounded-xl bg-flicker-cream p-4">
              <div className="flex items-center justify-between gap-3"><span className="font-semibold text-flicker-indigo">Strictly necessary</span><span className="text-xs font-semibold uppercase tracking-wide text-stone-500">Always on</span></div>
              <p className="mt-1 text-sm text-stone-600">{settings.necessaryText}</p>
            </div>
            {categories.map((c) => (
              <label key={c.key} className="block cursor-pointer rounded-xl border border-flicker-grey p-4 hover:border-flicker-indigo/40">
                <span className="flex items-center justify-between gap-3">
                  <span className="font-semibold text-flicker-indigo">{c.title}</span>
                  <input type="checkbox" className="h-5 w-5 accent-flicker-indigo" checked={choices[c.key]} onChange={(e) => setChoices({ ...choices, [c.key]: e.target.checked })} aria-describedby={`cookie-${c.key}-text`} />
                </span>
                <span id={`cookie-${c.key}-text`} className="mt-1 block text-sm text-stone-600">{c.text}</span>
              </label>
            ))}
          </fieldset>

          <div aria-live="polite" className="mt-4 min-h-5 text-sm">{message && !message.ok && <span role="alert" className="font-medium text-[#9a4528]">{message.text}</span>}</div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" disabled={busy} className={`${btn} bg-flicker-indigo text-white hover:bg-flicker-indigo-dark`} onClick={() => save('CUSTOM')}>Save preferences</button>
            <button type="button" disabled={busy} className={`${btn} bg-flicker-orange text-flicker-indigo hover:bg-[#ff8c26]`} onClick={() => save('ACCEPT_ALL')}>Accept all</button>
            {hasOptional
              ? <button type="button" disabled={busy} className={`${btn} border border-flicker-indigo text-flicker-indigo hover:bg-flicker-cream`} onClick={() => save('WITHDRAW')}>Withdraw consent</button>
              : <button type="button" disabled={busy} className={`${btn} border border-flicker-indigo text-flicker-indigo hover:bg-flicker-cream`} onClick={() => save('REJECT_NON_ESSENTIAL')}>Reject non-essential</button>}
          </div>
        </form>
      </dialog>
    </>
  );
}
