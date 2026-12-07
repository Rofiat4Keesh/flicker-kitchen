'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from './api-client';

/** Confirms, calls DELETE on an Admin API path, then navigates. */
export default function DeleteButton({ path, confirmText, redirectTo, label = 'Delete' }: { path: string; confirmText: string; redirectTo: string; label?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex flex-col items-start gap-2">
      <button
        type="button"
        className="fk-btn-danger"
        disabled={busy}
        onClick={async () => {
          if (!window.confirm(confirmText)) return;
          setBusy(true);
          setError(null);
          const res = await api(path, { method: 'DELETE' });
          setBusy(false);
          if (!res.ok) return setError(res.error);
          router.push(redirectTo);
          router.refresh();
        }}
      >
        {busy ? 'Deleting…' : label}
      </button>
      {error && <p role="alert" className="max-w-sm text-sm text-[#9a4528]">{error}</p>}
    </div>
  );
}
