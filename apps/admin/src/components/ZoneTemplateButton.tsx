'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from './api-client';
import { FormMessage } from './form';

/** Adds Nigeria's six geopolitical zones as inactive zones with no fees, for staff to complete. */
export default function ZoneTemplateButton({ missing }: { missing: string[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  return (
    <div className="space-y-2">
      <button
        type="button"
        className="fk-btn-secondary"
        disabled={busy}
        onClick={async () => {
          setBusy(true); setError(null); setSuccess(null);
          const res = await api<{ created: string[] }>('/shipping/zones/template', { json: {} });
          setBusy(false);
          if (!res.ok) return setError(res.error);
          setSuccess(res.data.created.length ? `Added ${res.data.created.join(', ')} (inactive, no fees). Enter the agreed fees and estimate, then make each zone active.` : 'All six zones already exist.');
          router.refresh();
        }}
      >
        {busy ? 'Adding…' : `Add Nigeria's geopolitical zones (${missing.length} missing)`}
      </button>
      <FormMessage error={error} success={success} />
    </div>
  );
}
