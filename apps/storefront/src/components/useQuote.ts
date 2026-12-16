'use client';
import { useEffect, useState } from 'react';
import type { QuoteLine } from '@/lib/cart';

export type Quote = { lines: QuoteLine[]; subtotals: Partial<Record<import('@flicker/db/currency').CurrencyCode, number>>; removed: string[]; moved: { from: string; productId: string; variantId: string }[]; itemCount: number };

/** Asks the server for current prices/availability of the given products (and chosen variants). */
export function useQuote(items: { productId: string; variantId?: string; quantity: number }[], enabled: boolean) {
  const [quote, setQuote] = useState<Quote | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const key = JSON.stringify(items);
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    setLoading(true);
    fetch('/api/cart/quote', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: key === '[]' ? '{"items":[]}' : JSON.stringify({ items }) })
      .then(async (r) => {
        const body = await r.json().catch(() => ({}));
        if (cancelled) return;
        if (!r.ok) throw new Error(body.error ?? 'Could not load prices.');
        setQuote(body.data);
        setError(null);
      })
      .catch((e: Error) => !cancelled && setError(e.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled]);
  return { quote, error, loading };
}
