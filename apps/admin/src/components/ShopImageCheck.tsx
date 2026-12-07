'use client';
import { useState } from 'react';

/**
 * Asks the shop (same website, outside /admin) for an image uploaded here. If the shop cannot
 * serve it, the Storefront is not using the same UPLOAD_DIR volume as the Admin Portal, which is
 * the usual reason uploaded images do not appear in the shop.
 */
export default function ShopImageCheck({ url }: { url: string | null }) {
  const [state, setState] = useState<'idle' | 'checking' | 'ok' | 'fail'>('idle');
  const [detail, setDetail] = useState('');
  if (!url) return <p className="text-sm text-stone-600">No uploaded image yet. Upload one on a product, then run this check.</p>;
  async function run() {
    setState('checking');
    try {
      const res = await fetch(url!, { cache: 'no-store' });
      const type = res.headers.get('content-type') ?? '';
      if (res.ok && type.startsWith('image/')) { setState('ok'); setDetail(''); }
      else { setState('fail'); setDetail(`The shop answered ${res.status}${type ? ` (${type})` : ''}.`); }
    } catch (e) {
      setState('fail'); setDetail(e instanceof Error ? e.message : 'Request failed.');
    }
  }
  return (
    <div className="space-y-2 text-sm">
      <button type="button" className="fk-btn-secondary" onClick={run} disabled={state === 'checking'}>{state === 'checking' ? 'Checking…' : 'Check that the shop can show uploaded images'}</button>
      {state === 'ok' && <p className="text-emerald-800" role="status">The shop serves uploaded images correctly ({url}).</p>}
      {state === 'fail' && <p className="text-[#9a4528]" role="alert">The shop could not load {url}. {detail} Make sure the Storefront and Admin Portal mount the same persistent volume at the same UPLOAD_DIR.</p>}
    </div>
  );
}
