'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from './api-client';

export default function ReviewModeration({ reviewId, status }: { reviewId: string; status: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function act(next: 'APPROVED' | 'REJECTED') {
    setBusy(true); setError(null);
    const res = await api(`/reviews/${reviewId}/moderate`, { json: { status: next } });
    setBusy(false);
    if (!res.ok) return setError(res.error);
    router.refresh();
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      {status !== 'APPROVED' && <button type="button" className="fk-btn-primary py-1.5" disabled={busy} onClick={() => act('APPROVED')}>Publish</button>}
      {status !== 'REJECTED' && <button type="button" className="fk-btn-secondary py-1.5" disabled={busy} onClick={() => act('REJECTED')}>Reject</button>}
      {error && <span role="alert" className="text-xs text-[#9a4528]">{error}</span>}
    </div>
  );
}
