'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from './api-client';
import { Checkbox, FormMessage, TextArea, TextField } from './form';

type Values = { bannerText: string; necessaryText: string; functionalText: string; analyticsText: string; marketingText: string; consentDurationDays: number };

export default function CookieSettingsForm({ initial, canEdit }: { initial: Values; canEdit: boolean }) {
  const router = useRouter();
  const [v, setV] = useState({ ...initial, consentDurationDays: String(initial.consentDurationDays), materialChange: false, changeNote: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [fe, setFe] = useState<Record<string, string[]>>({});

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (v.materialChange && !window.confirm('Every visitor will be asked for cookie consent again. Continue?')) return;
    setBusy(true); setError(null); setSuccess(null);
    const res = await api<{ version: number }>('/cookies/settings', { method: 'PUT', json: v });
    setBusy(false);
    if (!res.ok) { setError(res.error); setFe(res.fieldErrors ?? {}); return; }
    setFe({});
    setSuccess(`Saved as version ${res.data.version}.`);
    setV((x) => ({ ...x, materialChange: false, changeNote: '' }));
    router.refresh();
  }

  const t = (k: keyof Values, label: string, hint?: string) => (
    <TextArea label={label} rows={3} maxLength={1000} disabled={!canEdit} hint={hint} value={String(v[k])} onChange={(e) => setV({ ...v, [k]: e.target.value })} error={fe[k]} />
  );

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {t('bannerText', 'Banner text', 'Shown on the first visit, above the Accept all / Reject non-essential / Manage preferences buttons.')}
      {t('necessaryText', 'Strictly necessary (always on)')}
      {t('functionalText', 'Functional')}
      {t('analyticsText', 'Analytics')}
      {t('marketingText', 'Marketing')}
      <TextField label="Ask again after (days)" type="number" min={30} max={395} disabled={!canEdit} value={v.consentDurationDays} onChange={(e) => setV({ ...v, consentDurationDays: e.target.value })} error={fe.consentDurationDays} hint="How long a visitor's choice is remembered before we ask again." />
      {canEdit && (
        <>
          <TextField label="Change note" maxLength={500} value={v.changeNote} onChange={(e) => setV({ ...v, changeNote: e.target.value })} error={fe.changeNote} />
          <Checkbox label="This is a material change: ask every visitor again" hint="Use when cookie practices change, for example before adding an analytics or marketing tool." checked={v.materialChange} onChange={(e) => setV({ ...v, materialChange: e.target.checked })} />
          <FormMessage error={error} success={success} />
          <button type="submit" className="fk-btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save cookie settings'}</button>
        </>
      )}
    </form>
  );
}
