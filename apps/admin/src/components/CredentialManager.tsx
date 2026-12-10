'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from './api-client';
import { Checkbox, FormMessage, SelectField, TextArea, TextField } from './form';

/**
 * Credential forms. A secret value only exists in this browser while it is being typed: it is sent once over
 * the same-origin API, the field is cleared straight after, and no API ever sends a saved value back.
 */

export type ProviderOption = { key: string; serviceName: string; category: string; fixedEnvironment: string | null; fields: { name: string; label: string; type: string; hint?: string; display?: 'full'; choices?: string[] }[] };
export type LinkOption = { key: string; name: string; kind: 'supplier' | 'courier' };

const CATEGORIES: [string, string][] = [['PAYMENT', 'Payment'], ['SHIPPING', 'Shipping'], ['SUPPLIER', 'Supplier'], ['EMAIL', 'Email'], ['SECURITY', 'Security'], ['ANALYTICS', 'Analytics'], ['OTHER', 'Other']];
const TYPES: [string, string][] = [['API_KEY', 'API Key'], ['SECRET_KEY', 'Secret Key'], ['USERNAME', 'Username'], ['PASSWORD', 'Password'], ['SMTP', 'SMTP'], ['WEBHOOK', 'Webhook']];

type FE = Record<string, string[]>;

export function AddCredential({ providers, links = [], keyReady, keyProblem = null }: { providers: ProviderOption[]; links?: LinkOption[]; keyReady: boolean; keyProblem?: string | null }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [provider, setProvider] = useState(providers[0]?.key ?? 'other');
  const known = providers.find((p) => p.key === provider) ?? null;
  const link = links.find((l) => l.key === provider) ?? null;
  const [serviceName, setServiceName] = useState('');
  const [category, setCategory] = useState('SHIPPING');
  const [type, setType] = useState('API_KEY');
  const [name, setName] = useState(known?.fields[0]?.name ?? '');
  const [value, setValue] = useState('');
  const [environment, setEnvironment] = useState(known?.fixedEnvironment ?? 'PRODUCTION');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [fe, setFe] = useState<FE>({});

  const pick = (key: string) => {
    setProvider(key);
    const p = providers.find((x) => x.key === key);
    setName(p?.fields[0]?.name ?? (key.includes(':') ? 'API_KEY' : ''));
    if (p?.fixedEnvironment) setEnvironment(p.fixedEnvironment);
    setValue('');
    setFe({});
  };
  const field = known?.fields.find((f) => f.name === name);

  return (
    <div>
      <button type="button" className="fk-btn-primary" onClick={() => { setOpen(!open); setSuccess(null); }} aria-expanded={open} aria-controls="add-credential" data-testid="add-credential">
        {open ? 'Close' : 'Add a Credential'}
      </button>
      {open && (
        <form id="add-credential" className="fk-card mt-4 space-y-4 text-left" noValidate autoComplete="off" onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true); setError(null); setSuccess(null);
          const res = await api('/integrations/credentials', {
            json: {
              provider: known ? known.key : link ? link.key : 'other', serviceName: known ? known.serviceName : link ? link.name : serviceName,
              category: known ? known.category : link ? (link.kind === 'supplier' ? 'SUPPLIER' : 'SHIPPING') : category, type: known ? field?.type ?? type : type,
              name, value, environment, description: description || null,
            },
          });
          setBusy(false);
          setValue(''); // never keep the secret after sending it
          if (!res.ok) { setError(res.error); setFe(res.fieldErrors ?? {}); return; }
          setFe({}); setDescription('');
          setSuccess(field?.display === 'full' ? 'Setting saved. Use Test connection to verify it.' : 'Credential saved and encrypted. Use Test connection to verify it.');
          router.refresh();
        }}>
          {!keyReady && <p id="credential-key-problem" role="alert" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200" data-testid="key-problem">The server cannot encrypt credentials yet, so saving will be refused: {keyProblem ?? 'CREDENTIALS_ENCRYPTION_KEY is not set on the Admin service.'} Add it in Coolify on both services and redeploy.</p>}
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField label="Integration / service" value={provider} onChange={(e) => pick(e.target.value)} error={fe.provider}>
              {providers.map((p) => <option key={p.key} value={p.key}>{p.serviceName}</option>)}
              {links.some((l) => l.kind === 'supplier') && <optgroup label="Supplier / reseller">{links.filter((l) => l.kind === 'supplier').map((l) => <option key={l.key} value={l.key}>{l.name}</option>)}</optgroup>}
              {links.some((l) => l.kind === 'courier') && <optgroup label="Courier">{links.filter((l) => l.kind === 'courier').map((l) => <option key={l.key} value={l.key}>{l.name}</option>)}</optgroup>}
              <option value="other">Other service (analytics…)</option>
            </SelectField>
            {known || link ? (
              <TextField label="Category" value={CATEGORIES.find(([k]) => k === (known ? known.category : link!.kind === 'supplier' ? 'SUPPLIER' : 'SHIPPING'))?.[1] ?? ''} readOnly />
            ) : (
              <TextField label="Service name" required maxLength={80} value={serviceName} onChange={(e) => setServiceName(e.target.value)} error={fe.serviceName} hint="e.g. GIG Logistics" />
            )}
            {!known && !link && (
              <SelectField label="Category" value={category} onChange={(e) => setCategory(e.target.value)} error={fe.category}>
                {CATEGORIES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </SelectField>
            )}
            {known ? (
              <SelectField label="Credential name" value={name} onChange={(e) => setName(e.target.value)} error={fe.name}>
                {known.fields.map((f) => <option key={f.name} value={f.name}>{f.label}</option>)}
              </SelectField>
            ) : (
              <TextField label="Credential name" required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} error={fe.name} hint="e.g. API_KEY" />
            )}
            {known ? (
              <TextField label="Credential type" value={TYPES.find(([k]) => k === field?.type)?.[1] ?? ''} readOnly />
            ) : (
              <SelectField label="Credential type" value={type} onChange={(e) => setType(e.target.value)} error={fe.type}>
                {TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </SelectField>
            )}
            <SelectField label="Environment" value={environment} onChange={(e) => setEnvironment(e.target.value)} error={fe.environment} disabled={!!known?.fixedEnvironment} hint={known?.fixedEnvironment ? 'MPGS stays in test mode until live payments are approved.' : undefined}>
              <option value="TEST">Test</option>
              <option value="PRODUCTION">Production</option>
            </SelectField>
          </div>
          {field?.choices ? (
            <SelectField label="Value" value={value} onChange={(e) => setValue(e.target.value)} error={fe.value} hint={field.hint} data-testid="credential-value">
              <option value="">Choose…</option>
              {field.choices.map((c) => <option key={c} value={c}>{c}</option>)}
            </SelectField>
          ) : field?.display === 'full' ? (
            <TextField label="Value" required spellCheck={false} maxLength={200} value={value} onChange={(e) => setValue(e.target.value)} error={fe.value} hint={`${field.hint ? `${field.hint}. ` : ''}Not a secret: shown in full after saving (stored encrypted like every credential).`} data-testid="credential-value" />
          ) : (
            <TextField label="Credential value" required type="password" autoComplete="new-password" spellCheck={false} maxLength={4096} value={value} onChange={(e) => setValue(e.target.value)} error={fe.value} hint={`${field?.hint ? `${field.hint}. ` : ''}Encrypted before it is stored. After saving, only the last few characters are shown.`} data-testid="credential-value" />
          )}
          <TextArea label="Description (optional)" rows={2} maxLength={500} value={description} onChange={(e) => setDescription(e.target.value)} error={fe.description} />
          <FormMessage error={error} success={success} />
          {/* Only disabled while a request is running: every other problem is reported by the server next to the fields. */}
          <button className="fk-btn-primary" disabled={busy} aria-describedby={keyReady ? undefined : 'credential-key-problem'} data-testid="save-credential">{busy ? 'Saving…' : 'Save credential'}</button>
        </form>
      )}
    </div>
  );
}

export function CredentialActions({ id, label, description, isActive, visible = false, current = '', choices = null }: { id: string; label: string; description: string | null; isActive: boolean; visible?: boolean; current?: string; choices?: string[] | null }) {
  const router = useRouter();
  const [mode, setMode] = useState<'none' | 'edit' | 'replace'>('none');
  const [desc, setDesc] = useState(description ?? '');
  const [active, setActive] = useState(isActive);
  const [value, setValue] = useState(visible ? current : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fe, setFe] = useState<FE>({});
  const done = () => { setMode('none'); setError(null); setFe({}); router.refresh(); };
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <button type="button" className="fk-btn-secondary !px-3 !py-1 text-xs" onClick={() => setMode(mode === 'edit' ? 'none' : 'edit')} aria-expanded={mode === 'edit'}>Edit</button>
        <button type="button" className="fk-btn-secondary !px-3 !py-1 text-xs" onClick={() => setMode(mode === 'replace' ? 'none' : 'replace')} aria-expanded={mode === 'replace'}>{visible ? 'Change' : 'Replace'}</button>
        <button type="button" className="fk-btn-danger !px-3 !py-1 text-xs" disabled={busy} onClick={async () => {
          if (!window.confirm(`Delete the credential "${label}"? Integrations using it stop working until a new one is saved. This cannot be undone.`)) return;
          setBusy(true);
          const res = await api(`/integrations/credentials/${id}`, { method: 'DELETE' });
          setBusy(false);
          if (!res.ok) return setError(res.error);
          done();
        }}>Delete</button>
      </div>
      {mode === 'edit' && (
        <form className="space-y-2" onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          const res = await api(`/integrations/credentials/${id}`, { method: 'PATCH', json: { description: desc || null, isActive: active } });
          setBusy(false);
          if (!res.ok) { setError(res.error); setFe(res.fieldErrors ?? {}); return; }
          done();
        }}>
          <TextArea label="Description" rows={2} maxLength={500} value={desc} onChange={(e) => setDesc(e.target.value)} error={fe.description} />
          <Checkbox label="In use" hint="Switched off credentials are kept but not used by any integration." checked={active} onChange={(e) => setActive(e.target.checked)} />
          <button className="fk-btn-primary !px-3 !py-1 text-xs" disabled={busy}>Save</button>
        </form>
      )}
      {mode === 'replace' && (
        <form className="space-y-2" autoComplete="off" onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          const res = await api(`/integrations/credentials/${id}`, { method: 'PUT', json: { value } });
          setBusy(false);
          if (!visible) setValue('');
          if (!res.ok) { setError(res.error); setFe(res.fieldErrors ?? {}); return; }
          done();
        }}>
          {choices ? (
            <SelectField label="New value" value={value} onChange={(e) => setValue(e.target.value)} error={fe.value}>
              {choices.map((c) => <option key={c} value={c}>{c}</option>)}
            </SelectField>
          ) : visible ? (
            <TextField label="New value" spellCheck={false} required maxLength={200} value={value} onChange={(e) => setValue(e.target.value)} error={fe.value} />
          ) : (
            <TextField label="New value" type="password" autoComplete="new-password" spellCheck={false} required maxLength={4096} value={value} onChange={(e) => setValue(e.target.value)} error={fe.value} hint="Rotates the credential: the old value is overwritten and never shown." />
          )}
          <button className="fk-btn-primary !px-3 !py-1 text-xs" disabled={busy}>{visible ? 'Save value' : 'Replace value'}</button>
        </form>
      )}
      <FormMessage error={error} />
    </div>
  );
}

export function ProviderControls({ provider, environment, fixedEnvironment, testable, switchable = false, enabled = true }: { provider: string; environment: string; fixedEnvironment: string | null; testable: boolean; switchable?: boolean; enabled?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-end gap-2">
        <label className="text-xs font-medium text-stone-600">
          Environment in use
          <select className="fk-input mt-1 !py-1 text-sm" value={environment} disabled={busy || !!fixedEnvironment} onChange={async (e) => {
            setBusy(true); setError(null); setResult(null);
            const res = await api('/integrations/environment', { method: 'PUT', json: { provider, environment: e.target.value } });
            setBusy(false);
            if (!res.ok) return setError(res.error);
            router.refresh();
          }}>
            <option value="TEST">Test</option>
            <option value="PRODUCTION">Production</option>
          </select>
        </label>
        {switchable && (
          <button type="button" className={enabled ? 'fk-btn-secondary' : 'fk-btn-primary'} disabled={busy} data-testid={`switch-${provider}`} aria-pressed={enabled} onClick={async () => {
            if (enabled && !window.confirm('Switch this integration off? Its credentials are kept, but it stops being used until you switch it on again.')) return;
            setBusy(true); setError(null); setResult(null);
            const res = await api('/integrations/switch', { method: 'PUT', json: { provider, enabled: !enabled } });
            setBusy(false);
            if (!res.ok) return setError(res.error);
            router.refresh();
          }}>{enabled ? 'Switch off' : 'Switch on'}</button>
        )}
        {testable && (
          <button type="button" className="fk-btn-secondary" disabled={busy} data-testid={`test-${provider}`} onClick={async () => {
            setBusy(true); setError(null); setResult(null);
            const res = await api<{ ok: boolean; message: string }>('/integrations/test', { json: { provider, environment } });
            setBusy(false);
            if (!res.ok) return setError(res.error);
            setResult(res.data);
            router.refresh();
          }}>{busy ? 'Testing…' : 'Test connection'}</button>
        )}
      </div>
      {result && <p role="status" className={`text-sm ${result.ok ? 'text-emerald-700' : 'text-[#9a4528]'}`}>{result.ok ? 'Connected: ' : 'Failed: '}{result.message}</p>}
      <FormMessage error={error} />
    </div>
  );
}

/**
 * Set or replace one field of an integration card in place (e.g. Turnstile site key and secret key), through the
 * same encrypted credential API as "Add a Credential". Secrets are typed into a password field and cleared after
 * sending; only non-secret settings are prefilled with their current value.
 */
export function FieldEditor({ provider, serviceName, category, environment, field, keyReady }: {
  provider: string; serviceName: string; category: string; environment: string; keyReady: boolean;
  field: { name: string; label: string; type: string; credentialId: string | null; secret: boolean; visible: boolean; choices: string[] | null; hint: string | null; masked: string | null };
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fe, setFe] = useState<FE>({});
  const replacing = !!field.credentialId;
  const start = () => { setOpen(true); setError(null); setFe({}); setValue(field.visible && replacing ? field.masked ?? '' : field.choices?.[0] ?? ''); };
  if (!open) {
    return <button type="button" className="fk-btn-secondary !px-3 !py-1 text-xs" onClick={start} data-testid={`set-${provider}-${field.name}`} aria-label={`${replacing ? (field.visible ? 'Change' : 'Replace') : 'Set'} ${field.label}`}>{replacing ? (field.visible ? 'Change' : 'Replace') : 'Set'}</button>;
  }
  return (
    <form className="w-full space-y-2 rounded-xl bg-stone-50 p-3" noValidate autoComplete="off" data-testid={`editor-${provider}-${field.name}`} onSubmit={async (e) => {
      e.preventDefault();
      setBusy(true); setError(null);
      const res = replacing
        ? await api(`/integrations/credentials/${field.credentialId}`, { method: 'PUT', json: { value } })
        : await api('/integrations/credentials', { json: { provider, serviceName, category, type: field.type, name: field.name, value, environment, description: null } });
      setBusy(false);
      if (field.secret) setValue(''); // never keep a secret after sending it
      if (!res.ok) { setError(res.error); setFe(res.fieldErrors ?? {}); return; }
      setOpen(false); setFe({});
      router.refresh();
    }}>
      {field.choices ? (
        <SelectField label={field.label} value={value} onChange={(e) => setValue(e.target.value)} error={fe.value} hint={field.hint ?? undefined}>
          {field.choices.map((c) => <option key={c} value={c}>{c}</option>)}
        </SelectField>
      ) : (
        <TextField label={field.label} type={field.secret ? 'password' : 'text'} autoComplete={field.secret ? 'new-password' : 'off'} spellCheck={false} required maxLength={field.visible ? 200 : 4096}
          value={value} onChange={(e) => setValue(e.target.value)} error={fe.value}
          hint={`${field.hint ? `${field.hint}. ` : ''}${field.secret ? 'Encrypted before it is stored; only the last characters are shown.' : 'Saved encrypted; shown in full (not a secret).'} Saved for ${environment === 'TEST' ? 'Test' : 'Production'}.`} />
      )}
      {!keyReady && <p className="text-xs text-amber-900">The server cannot encrypt yet (CREDENTIALS_ENCRYPTION_KEY): saving will be refused.</p>}
      <FormMessage error={error} />
      <div className="flex gap-2">
        <button className="fk-btn-primary !px-3 !py-1 text-xs" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
        <button type="button" className="fk-btn-secondary !px-3 !py-1 text-xs" disabled={busy} onClick={() => { setOpen(false); setValue(''); }}>Cancel</button>
      </div>
    </form>
  );
}

/** Real delivery test: sends one email with the settings in use (same path as order emails). */
export function TestEmail() {
  const [to, setTo] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [fe, setFe] = useState<FE>({});
  return (
    <form className="flex flex-wrap items-end gap-2" noValidate onSubmit={async (e) => {
      e.preventDefault();
      setBusy(true); setError(null); setSuccess(null);
      const res = await api('/integrations/test-email', { json: { to } });
      setBusy(false);
      if (!res.ok) { setError(res.error); setFe(res.fieldErrors ?? {}); return; }
      setFe({}); setSuccess(`Test email sent to ${to}. Check that inbox (and spam).`);
    }}>
      <div className="min-w-56 flex-1"><TextField label="Send a test email to" type="email" required maxLength={254} value={to} onChange={(e) => setTo(e.target.value)} error={fe.to} /></div>
      <button className="fk-btn-secondary" disabled={busy} data-testid="send-test-email">{busy ? 'Sending…' : 'Send test email'}</button>
      <div className="w-full"><FormMessage error={error} success={success} /></div>
    </form>
  );
}

/**
 * Warns when the Storefront (same origin, /api/health) has no CREDENTIALS_ENCRYPTION_KEY or a different one:
 * it would then silently ignore credentials saved here. Only one-way key ids are compared, never keys.
 */
export function StorefrontKeyCheck({ adminKeyId }: { adminKeyId: string }) {
  const [state, setState] = useState<{ kind: 'same' | 'missing' | 'different' | 'unknown'; keyId?: string }>({ kind: 'unknown' });
  useEffect(() => {
    let live = true;
    fetch('/api/health', { cache: 'no-store' })
      .then((r) => r.json())
      .then((b: { credentialKey?: string | null }) => {
        if (!live || !b || !('credentialKey' in b)) return;
        setState(!b.credentialKey ? { kind: 'missing' } : b.credentialKey === adminKeyId ? { kind: 'same' } : { kind: 'different', keyId: String(b.credentialKey).slice(0, 12) });
      })
      .catch(() => {});
    return () => { live = false; };
  }, [adminKeyId]);
  if (state.kind === 'same') return <p className="text-xs text-emerald-700" data-testid="storefront-key" data-state="same">Storefront uses the same encryption key.</p>;
  if (state.kind === 'unknown') return null;
  return (
    <p role="alert" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200" data-testid="storefront-key" data-state={state.kind}>
      {state.kind === 'missing'
        ? 'The Storefront has no CREDENTIALS_ENCRYPTION_KEY: it cannot read credentials saved here and keeps using its Coolify variables. Set the same value on the Storefront service and redeploy it.'
        : `The Storefront uses a different CREDENTIALS_ENCRYPTION_KEY (key ${state.keyId}): it cannot read credentials saved here. Copy the Admin value to the Storefront service and redeploy it.`}
    </p>
  );
}
