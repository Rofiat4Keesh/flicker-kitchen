'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from './api-client';
import { FormMessage, TextField } from './form';

export default function NewPolicyForm() {
  const router = useRouter();
  const [v, setV] = useState({ title: '', slug: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fe, setFe] = useState<Record<string, string[]>>({});

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    const res = await api<{ id: string; revisionId: string }>('/policies', { json: v });
    setBusy(false);
    if (!res.ok) { setError(res.error); setFe(res.fieldErrors ?? {}); return; }
    router.push(`/policies/${res.data.id}/revisions/${res.data.revisionId}`);
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <TextField label="Title" required maxLength={120} value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} error={fe.title} />
      <TextField label="Web address" required maxLength={60} hint="Shown as /policies/<address>, e.g. warranty." value={v.slug} onChange={(e) => setV({ ...v, slug: e.target.value })} error={fe.slug} />
      <FormMessage error={error} />
      <button type="submit" className="fk-btn-primary" disabled={busy}>{busy ? 'Creating…' : 'Create draft policy'}</button>
    </form>
  );
}
