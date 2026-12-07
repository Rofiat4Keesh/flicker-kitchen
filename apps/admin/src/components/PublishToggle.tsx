'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from './api-client';

export default function PublishToggle({ productId, status, name }: { productId: string; status: 'DRAFT' | 'ACTIVE' | 'ARCHIVED'; name: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const next = status === 'ACTIVE' ? 'DRAFT' : 'ACTIVE';
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button
        type="button"
        disabled={busy}
        aria-label={`${next === 'ACTIVE' ? 'Publish' : 'Unpublish'} ${name}`}
        className={`rounded-full px-3 py-1 text-xs font-semibold ${next === 'ACTIVE' ? 'bg-flicker-orange text-flicker-indigo hover:bg-[#FF8F26]' : 'border border-stone-300 text-stone-700 hover:bg-stone-50'}`}
        onClick={async () => {
          setBusy(true); setError(null);
          const res = await api(`/products/${productId}/status`, { method: 'PUT', json: { status: next } });
          setBusy(false);
          if (!res.ok) return setError(res.error);
          router.refresh();
        }}
      >
        {busy ? '…' : next === 'ACTIVE' ? 'Publish' : 'Unpublish'}
      </button>
      {error && <span className="text-[11px] text-red-700">{error}</span>}
    </span>
  );
}
