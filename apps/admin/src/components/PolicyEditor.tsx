'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from './api-client';
import { FormMessage, TextField } from './form';
import PolicyContent from './PolicyContent';

type Values = { title: string; body: string; changeNote: string; effectiveDate: string };

export default function PolicyEditor({ policyId, revisionId, initial }: { policyId: string; revisionId: string; initial: Values }) {
  const router = useRouter();
  const [v, setV] = useState<Values>(initial);
  const [tab, setTab] = useState<'edit' | 'preview'>('edit');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [fe, setFe] = useState<Record<string, string[]>>({});
  const open = (v.title + v.body).split('[TO CONFIRM').length - 1;

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null); setSuccess(null);
    const res = await api(`/policies/${policyId}/revisions/${revisionId}`, { method: 'PATCH', json: v });
    setBusy(false);
    if (!res.ok) { setError(res.error); setFe(res.fieldErrors ?? {}); return; }
    setFe({});
    setSuccess('Draft saved.');
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Title" required maxLength={120} value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} error={fe.title} />
        <TextField label="Effective date" type="date" hint="Leave blank to use the publication date." value={v.effectiveDate} onChange={(e) => setV({ ...v, effectiveDate: e.target.value })} error={fe.effectiveDate} />
      </div>
      <TextField label="Change note" maxLength={500} hint="What changed in this version (shown in the revision history, not to customers)." value={v.changeNote} onChange={(e) => setV({ ...v, changeNote: e.target.value })} error={fe.changeNote} />

      <div>
        <div role="tablist" aria-label="Policy text" className="mb-2 flex gap-2">
          <button type="button" role="tab" aria-selected={tab === 'edit'} className={tab === 'edit' ? 'fk-btn-primary py-1.5' : 'fk-btn-secondary py-1.5'} onClick={() => setTab('edit')}>Edit text</button>
          <button type="button" role="tab" aria-selected={tab === 'preview'} className={tab === 'preview' ? 'fk-btn-primary py-1.5' : 'fk-btn-secondary py-1.5'} onClick={() => setTab('preview')}>Preview</button>
        </div>
        {tab === 'edit' ? (
          <div>
            <label htmlFor="policy-body" className="fk-label">Policy text</label>
            <textarea id="policy-body" className="fk-input min-h-[28rem] font-mono text-xs leading-6" value={v.body} onChange={(e) => setV({ ...v, body: e.target.value })} aria-describedby="policy-body-hint" aria-invalid={fe.body?.length ? true : undefined} />
            <p id="policy-body-hint" className="mt-1 text-xs text-stone-500">
              Format: <code>## Heading</code>, <code>### Sub-heading</code>, <code>- list item</code>, <code>1. step</code>, <code>**bold**</code>, <code>[link text](/policies/privacy)</code>. Leave a blank line between paragraphs.
            </p>
            {fe.body?.length ? <p className="mt-1 text-xs font-medium text-[#9a4528]">{fe.body.join(' ')}</p> : null}
          </div>
        ) : (
          <div role="tabpanel" className="rounded-xl border border-stone-200 bg-white p-5"><h2 className="mb-3 text-xl font-semibold text-flicker-indigo">{v.title}</h2><PolicyContent body={v.body} /></div>
        )}
      </div>

      <p className={`text-sm ${open ? 'text-amber-900' : 'text-flicker-indigo'}`} aria-live="polite">
        {open ? `${open} item${open === 1 ? '' : 's'} marked [TO CONFIRM…] must be replaced with confirmed decisions before this draft can be approved.` : 'No [TO CONFIRM] items left.'}
      </p>
      <FormMessage error={error} success={success} />
      <button type="submit" className="fk-btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save draft'}</button>
    </form>
  );
}
