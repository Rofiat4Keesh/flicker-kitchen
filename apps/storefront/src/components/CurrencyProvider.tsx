'use client';
import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { convertAmount, CURRENCY_COOKIE, CURRENCY_META, formatCurrency, isCurrency, ngnPerMap, type CurrencyCode, type ForeignCurrency, type RateMap } from '@flicker/db/currency';
import { hasConsent } from '@/lib/consent-client';
import { Icon } from './Icons';

type Ctx = { display: CurrencyCode; available: CurrencyCode[]; rates: RateMap; setDisplay: (c: CurrencyCode) => void; ready: boolean };
const CurrencyContext = createContext<Ctx>({ display: 'NGN', available: ['NGN'], rates: {}, setDisplay: () => {}, ready: false });

export function useCurrency() {
  return useContext(CurrencyContext);
}

function readCookie(): CurrencyCode | null {
  const v = document.cookie.split('; ').find((c) => c.startsWith(`${CURRENCY_COOKIE}=`))?.split('=')[1];
  return isCurrency(v) ? v : null;
}

/**
 * Display currency chosen by the visitor. The choice is a session cookie, kept longer only with
 * functional-cookie consent. Conversions use the rates in force (manual rates override automatic
 * ones); with no rate a currency is not offered and prices stay in naira. Orders are charged in naira.
 */
export function CurrencyProvider({ children }: { children: ReactNode }) {
  const [display, setDisplayState] = useState<CurrencyCode>('NGN');
  const [available, setAvailable] = useState<CurrencyCode[]>(['NGN']);
  const [rates, setRates] = useState<RateMap>({});
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/currency', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((body) => {
        if (cancelled || !body) return;
        const list = ['NGN', ...((body.data.currencies ?? []) as ForeignCurrency[])] as CurrencyCode[];
        setAvailable(list);
        setRates(body.data.rates ?? {});
        const saved = readCookie();
        if (saved && list.includes(saved)) setDisplayState(saved);
      })
      .catch(() => {})
      .finally(() => !cancelled && setReady(true));
    return () => { cancelled = true; };
  }, []);

  const setDisplay = useCallback((c: CurrencyCode) => {
    setDisplayState(c);
    const persist = hasConsent('functional') ? `; Max-Age=${365 * 86400}` : '';
    document.cookie = `${CURRENCY_COOKIE}=${c}; Path=/; SameSite=Lax${persist}${location.protocol === 'https:' ? '; Secure' : ''}`;
  }, []);

  const value = useMemo(() => ({ display: available.includes(display) ? display : ('NGN' as CurrencyCode), available, rates, setDisplay, ready }), [display, available, rates, setDisplay, ready]);
  return <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>;
}

/** A catalogue price shown in the visitor's display currency; converted prices are marked approximate. */
export function Price({ amount, currency, className }: { amount: number; currency: CurrencyCode; className?: string }) {
  const { display, rates } = useCurrency();
  const converted = display !== currency ? convertAmount(amount, currency, display, ngnPerMap(rates)) : null;
  if (converted === null) return <span className={className}>{formatCurrency(amount, currency, { decimals: false })}</span>;
  return (
    <span className={className} title={`Approximate. Charged as ${formatCurrency(amount, currency)}.`}>
      ≈ {formatCurrency(converted, display)}
    </span>
  );
}

/** Header currency selector: a button with the current symbol and code that opens a short menu. */
export function CurrencySwitcher({ className = '', compact = false }: { className?: string; compact?: boolean }) {
  const { display, available, setDisplay } = useCurrency();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const menuId = useId();
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDoc); document.removeEventListener('keydown', onKey); };
  }, [open]);
  if (available.length < 2) return null;
  const meta = CURRENCY_META[display];
  return (
    <div ref={ref} className={`relative ${className}`}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={`Prices shown in ${meta.name}. Change currency`}
        data-tooltip="Change currency"
        onClick={() => setOpen((v) => !v)}
        className="fk-tip inline-flex h-10 items-center gap-1.5 rounded-full border border-flicker-grey bg-white px-3 text-xs font-semibold text-flicker-indigo transition hover:border-flicker-indigo focus:outline-none focus-visible:ring-2 focus-visible:ring-flicker-orange"
        data-testid="currency-button"
      >
        <span aria-hidden className="text-sm">{meta.symbol}</span>{!compact && <span>{display}</span>}
        <Icon name="chevron" className={`h-3 w-3 transition ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <ul id={menuId} role="listbox" aria-label="Show prices in" className="absolute right-0 top-full z-50 mt-2 w-56 overflow-hidden rounded-2xl border border-stone-200 bg-white p-1 text-sm shadow-xl">
          {available.map((c) => (
            <li key={c} role="option" aria-selected={c === display}>
              <button type="button" onClick={() => { setDisplay(c); setOpen(false); }} className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left hover:bg-flicker-cream ${c === display ? 'bg-flicker-cream font-semibold text-flicker-indigo' : 'text-stone-700'}`}>
                <span aria-hidden className="grid h-7 w-7 place-items-center rounded-full bg-flicker-grey text-sm text-flicker-indigo">{CURRENCY_META[c].symbol}</span>
                <span className="flex-1">{c}<span className="block text-xs font-normal text-stone-500">{CURRENCY_META[c].name}</span></span>
                {c === display && <Icon name="check" className="h-4 w-4 text-flicker-orange-deep" />}
              </button>
            </li>
          ))}
          <li className="px-3 pb-2 pt-1 text-[11px] leading-4 text-stone-500">Other currencies are approximate. You pay in naira (₦).</li>
        </ul>
      )}
    </div>
  );
}

/** One-line explanation shown wherever converted prices appear. */
export function CurrencyNote({ chargeCurrency = 'NGN' }: { chargeCurrency?: CurrencyCode }) {
  const { display, rates } = useCurrency();
  if (display === chargeCurrency || display === 'NGN') return null;
  const r = rates[display];
  if (!r) return null;
  const date = new Date(r.observedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  return (
    <p className="text-xs leading-5 text-stone-500" data-testid="currency-note">
      {CURRENCY_META[display].name} amounts are approximate, using 1 {display} = {formatCurrency(r.ngnPer, 'NGN', { decimals: true })} ({r.source}{r.kind === 'AUTOMATIC' ? ', automatic' : ''}, {date}). You will be charged in {chargeCurrency === 'NGN' ? 'Nigerian Naira (₦)' : CURRENCY_META[chargeCurrency].name}.
    </p>
  );
}
