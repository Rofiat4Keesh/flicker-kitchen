'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from './api-client';

type Action = { label: string; path: string; confirm?: string; tone?: 'primary' | 'secondary'; json?: unknown; openNewRevision?: boolean };

/** Workflow buttons (new draft, approve, publish, unpublish). The server re-checks every permission and state. */
export default function PolicyActions({ policyId, actions }: { policyId: string; actions: Action[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  if (!actions.length) return null;

  async function run(a: Action) {
    if (a.confirm && !window.confirm(a.confirm)) return;
    setBusy(a.label); setMsg(null);
    const res = await api<{ id?: string }>(`/policies/${policyId}${a.path}`, { json: a.json ?? {} });
    setBusy(null);
    if (!res.ok) return setMsg({ ok: false, text: res.error });
    setMsg({ ok: true, text: `${a.label}: done.` });
    if (a.openNewRevision && res.data.id) router.push(`/policies/${policyId}/revisions/${res.data.id}`);
    router.refresh();
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {actions.map((a) => (
          <button key={a.label} type="button" className={a.tone === 'primary' ? 'fk-btn-primary' : 'fk-btn-secondary'} disabled={busy !== null} onClick={() => run(a)}>
            {busy === a.label ? '…' : a.label}
          </button>
        ))}
      </div>
      <p aria-live="polite" role={msg && !msg.ok ? 'alert' : undefined} className={`text-sm ${msg?.ok ? 'text-flicker-indigo' : 'text-[#9a4528]'}`}>{msg?.text}</p>
    </div>
  );
}
