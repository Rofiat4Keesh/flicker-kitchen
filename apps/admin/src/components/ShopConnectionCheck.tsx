'use client';
import { useEffect, useState } from 'react';

type Snapshot = { activeProducts: number; totalProducts: number; fingerprint: string };
type State = { kind: 'checking' } | { kind: 'ok'; shop: Snapshot } | { kind: 'other-db'; shop: Snapshot } | { kind: 'unreachable'; detail: string };

/**
 * Asks the shop (same website, outside /admin) what it sees in the database and compares it with
 * what the Admin Portal sees. Explains the usual reasons the shop says "New products are coming soon".
 */
export default function ShopConnectionCheck({ admin }: { admin: Snapshot }) {
  const [state, setState] = useState<State>({ kind: 'checking' });
  async function run() {
    setState({ kind: 'checking' });
    try {
      const res = await fetch('/api/health', { cache: 'no-store' });
      const body = await res.json().catch(() => null);
      if (!res.ok || !body?.ok) return setState({ kind: 'unreachable', detail: res.ok ? 'The shop could not read the database.' : `The shop answered ${res.status}.` });
      const shop = body as Snapshot;
      setState(shop.fingerprint === admin.fingerprint ? { kind: 'ok', shop } : { kind: 'other-db', shop });
    } catch {
      setState({ kind: 'unreachable', detail: 'The shop did not answer.' });
    }
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void run(); }, []);

  return (
    <div className="space-y-2 text-sm" data-testid="shop-connection">
      {state.kind === 'checking' && <p className="text-stone-600">Checking what the shop sees…</p>}
      {state.kind === 'ok' && (state.shop.activeProducts > 0
        ? <p className="text-emerald-800" role="status">The shop uses the same database and shows {state.shop.activeProducts} Active product{state.shop.activeProducts === 1 ? '' : 's'}.</p>
        : <p className="text-[#9a4528]" role="alert">The shop uses the same database but has <strong>no Active products</strong>, so it says &ldquo;New products are coming soon&rdquo;. {admin.totalProducts > 0 ? 'Open Products and use Publish (or set Status to Active) on the products you want to sell.' : 'Add products in Products and set them to Active.'}</p>)}
      {state.kind === 'other-db' && <p className="text-[#9a4528]" role="alert"><strong>The shop is connected to a different database</strong> from the Admin Portal (the shop sees {state.shop.activeProducts} Active of {state.shop.totalProducts} products; the Admin Portal sees {admin.activeProducts} of {admin.totalProducts}). Set the Storefront&apos;s DATABASE_URL to the same value as the Admin Portal&apos;s and redeploy the Storefront.</p>}
      {state.kind === 'unreachable' && <p className="text-[#9a4528]" role="alert">The shop health check failed: {state.detail} Check that the Storefront is running and its DATABASE_URL is correct.</p>}
      {state.kind !== 'checking' && <button type="button" className="fk-btn-secondary" onClick={run}>Check again</button>}
    </div>
  );
}
