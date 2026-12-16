'use client';
import { useEffect, useState } from 'react';
import { NIGERIAN_STATES } from '@flicker/db/shipping';
import { formatCurrency } from '@flicker/db/currency';
import { Icon } from './Icons';

type Ship = { status: 'QUOTED' | 'TO_BE_CONFIRMED'; fee?: number; zoneName: string | null; estimate: string | null; message: string | null };

/** Delivery fee and estimate for one unit of this product (or chosen variant) to a chosen state (server-calculated). */
export default function DeliveryCheck({ productId, variantId }: { productId: string; variantId?: string | null }) {
  const [state, setState] = useState('');
  const [ship, setShip] = useState<Ship | null>(null);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (!state) { setShip(null); return; }
    let cancelled = false;
    setLoading(true);
    fetch('/api/shipping/quote', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ country: 'NG', state, items: [{ productId, ...(variantId ? { variantId } : {}), quantity: 1 }] }) })
      .then((r) => (r.ok ? r.json() : null))
      .then((b) => !cancelled && setShip(b?.data ?? null))
      .catch(() => !cancelled && setShip(null))
      .finally(() => !cancelled && setLoading(false));
    return () => { cancelled = true; };
  }, [state, productId, variantId]);
  return (
    <section aria-labelledby="dc-title" className="rounded-2xl border border-stone-200 bg-white p-4 text-sm">
      <h2 id="dc-title" className="flex items-center gap-2 font-semibold text-flicker-indigo"><Icon name="truck" className="h-5 w-5 text-flicker-orange-deep" />Delivery</h2>
      <label className="mt-3 block text-stone-700">Deliver to
        <select value={state} onChange={(e) => setState(e.target.value)} className="mt-1 block w-full rounded-xl border border-stone-300 bg-white px-3 py-2">
          <option value="">Choose your state</option>
          {NIGERIAN_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </label>
      <div className="mt-3 min-h-10 text-stone-700" aria-live="polite" data-testid="delivery-check">
        {loading ? 'Checking…' : ship ? (
          <>
            <p>{ship.status === 'QUOTED' && ship.fee !== undefined ? <>Delivery fee: <strong>{formatCurrency(ship.fee, 'NGN', { decimals: false })}</strong> for one item{ship.zoneName ? ` (${ship.zoneName})` : ''}.</> : ship.message}</p>
            {ship.estimate && <p className="text-stone-600">Estimated delivery: {ship.estimate} after your order is confirmed.</p>}
          </>
        ) : state ? 'Our team will confirm delivery for your address.' : 'Choose a state to see the delivery fee and estimate.'}
      </div>
      <p className="mt-2 text-xs text-stone-500">Delivering outside Nigeria? Choose your country at checkout to request a shipping quotation.</p>
    </section>
  );
}
