'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { convertAmount, CURRENCY_COOKIE, formatCurrency, type CurrencyCode } from '@flicker/db/currency';
import { hasConsent } from '@/lib/consent-client';

type Rate = { ngnPerUsd: number; source: string; observedAt: string } | null;
type Ctx = { display: CurrencyCode; usdEnabled: boolean; rate: Rate; setDisplay: (c: CurrencyCode) => void };
const CurrencyContext = createContext<Ctx>({ display: 'NGN', usdEnabled: false, rate: null, setDisplay: () => {} });

export function useCurrency() {
  return useContext(CurrencyContext);
}

function readCookie(): CurrencyCode | null {
  const v = document.cookie.split('; ').find((c) => c.startsWith(`${CURRENCY_COOKIE}=`))?.split('=')[1];
  return v === 'USD' || v === 'NGN' ? v : null;
}

/**
 * Display currency chosen by the visitor. The choice is a session cookie, kept longer only with
 * functional-cookie consent. Conversion uses the rate recorded by staff; with no rate, prices stay in naira.
 */
export function CurrencyProvider({ children }: { children: ReactNode }) {
  const [display, setDisplayState] = useState<CurrencyCode>('NGN');
  const [usdEnabled, setUsdEnabled] = useState(false);
  const [rate, setRate] = useState<Rate>(null);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/currency', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((body) => {
        if (cancelled || !body) return;
        setUsdEnabled(body.data.usdEnabled);
        setRate(body.data.rate);
        if (body.data.usdEnabled && readCookie() === 'USD') setDisplayState('USD');
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  const setDisplay = useCallback((c: CurrencyCode) => {
    setDisplayState(c);
    const persist = hasConsent('functional') ? `; Max-Age=${365 * 86400}` : '';
    document.cookie = `${CURRENCY_COOKIE}=${c}; Path=/; SameSite=Lax${persist}${location.protocol === 'https:' ? '; Secure' : ''}`;
  }, []);

  const value = useMemo(() => ({ display: usdEnabled ? display : 'NGN' as CurrencyCode, usdEnabled, rate, setDisplay }), [display, usdEnabled, rate, setDisplay]);
  return <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>;
}

/** A catalogue price shown in the visitor's display currency; converted prices are marked approximate. */
export function Price({ amount, currency, className }: { amount: number; currency: CurrencyCode; className?: string }) {
  const { display, rate } = useCurrency();
  const converted = display !== currency ? convertAmount(amount, currency, display, rate?.ngnPerUsd ?? null) : null;
  if (converted === null) return <span className={className}>{formatCurrency(amount, currency, { decimals: false })}</span>;
  return (
    <span className={className} title={`Approximate. Charged as ${formatCurrency(amount, currency)}.`}>
      ≈ {formatCurrency(converted, display)}
    </span>
  );
}

export function CurrencySwitcher({ className }: { className?: string }) {
  const { display, usdEnabled, setDisplay } = useCurrency();
  if (!usdEnabled) return null;
  return (
    <label className={`inline-flex items-center gap-1 text-xs font-semibold text-flicker-indigo ${className ?? ''}`}>
      <span className="sr-only">Show prices in</span>
      <select value={display} onChange={(e) => setDisplay(e.target.value as CurrencyCode)} className="rounded-full border border-flicker-grey bg-white px-2 py-1 text-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-flicker-orange" aria-label="Show prices in">
        <option value="NGN">₦ NGN</option>
        <option value="USD">$ USD</option>
      </select>
    </label>
  );
}

/** One-line explanation shown wherever converted prices appear. */
export function CurrencyNote({ chargeCurrency = 'NGN' }: { chargeCurrency?: CurrencyCode }) {
  const { display, rate } = useCurrency();
  if (display === chargeCurrency || !rate) return null;
  const date = new Date(rate.observedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  return (
    <p className="text-xs leading-5 text-stone-500" data-testid="currency-note">
      US dollar amounts are approximate, using 1 USD = {formatCurrency(rate.ngnPerUsd, 'NGN', { decimals: true })} ({rate.source}, {date}). You will be charged in {chargeCurrency === 'NGN' ? 'Nigerian Naira (₦)' : 'US dollars'}.
    </p>
  );
}
