'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from './api-client';
import { FormMessage, SelectField, TextField } from './form';

export function CjMarkupForm({ markupPercent }: { markupPercent: number }) {
  const router = useRouter();
  const [value, setValue] = useState(String(markupPercent));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ error?: string; success?: string; field?: string[] }>({});
  return (
    <form
      className="flex flex-wrap items-end gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true); setMsg({});
        const res = await api('/cj/settings', { method: 'PUT', json: { markupPercent: value } });
        setBusy(false);
        if (!res.ok) return setMsg({ error: res.error, field: res.fieldErrors?.markupPercent });
        setMsg({ success: 'Markup saved. New imports use it; run "Update prices and stock" to reprice imported products.' });
        router.refresh();
      }}
    >
      <div className="w-40"><TextField label="Markup (%)" name="markupPercent" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} error={msg.field} required /></div>
      <button className="fk-btn-primary" disabled={busy} type="submit">{busy ? 'Saving…' : 'Save markup'}</button>
      <div className="basis-full"><FormMessage error={msg.error} success={msg.success} /></div>
    </form>
  );
}

export function CjSyncButton({ disabled }: { disabled?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ error?: string; success?: string }>({});
  return (
    <div className="space-y-2">
      <button
        type="button"
        className="fk-btn-secondary"
        disabled={busy || disabled}
        onClick={async () => {
          setBusy(true); setMsg({});
          const res = await api<{ checked: number; priceChanged: number; stockChanged: number; failed: { name: string; error: string }[]; remaining: number }>('/cj/sync', { method: 'POST' });
          setBusy(false);
          if (!res.ok) return setMsg({ error: res.error });
          const d = res.data;
          setMsg({
            success: `Checked ${d.checked} product(s): ${d.priceChanged} price change(s), ${d.stockChanged} stock change(s).${d.remaining ? ` ${d.remaining} more: run again.` : ''}`,
            error: d.failed.length ? `Could not update: ${d.failed.map((f) => `${f.name} (${f.error})`).join('; ')}` : undefined,
          });
          router.refresh();
        }}
      >
        {busy ? 'Updating… (CJ allows one request per second)' : 'Update prices and stock'}
      </button>
      <FormMessage error={msg.error} success={msg.success} />
    </div>
  );
}

export function CjImportButton({ pid, vid, label, categories }: { pid: string; vid: string; label: string; categories: { id: string; name: string }[] }) {
  const router = useRouter();
  const [categoryId, setCategoryId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex flex-wrap items-end gap-2">
      <div className="w-44">
        <SelectField label="Category" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
          <option value="">No category</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </SelectField>
      </div>
      <button
        type="button"
        className="fk-btn-primary"
        disabled={busy}
        aria-label={`Import ${label}`}
        onClick={async () => {
          setBusy(true); setError(null);
          const res = await api<{ id: string }>('/cj/import', { json: { pid, vid, categoryId: categoryId || null } });
          setBusy(false);
          if (!res.ok) {
            const existing = res.fieldErrors?.productId?.[0];
            if (existing) return router.push(`/products/${existing}`);
            return setError(res.error);
          }
          router.push(`/products/${res.data.id}`);
        }}
      >
        {busy ? 'Importing…' : 'Import and publish'}
      </button>
      {error && <p className="basis-full text-xs text-red-700">{error}</p>}
    </div>
  );
}

export function CjDispatchForm({ fromCountryCode, logisticName }: { fromCountryCode: string; logisticName: string | null }) {
  const router = useRouter();
  const [from, setFrom] = useState(fromCountryCode);
  const [method, setMethod] = useState(logisticName ?? '');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ error?: string; success?: string; fe?: Record<string, string[]> }>({});
  return (
    <form
      className="flex flex-wrap items-end gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true); setMsg({});
        const res = await api('/cj/settings', { method: 'PUT', json: { fromCountryCode: from, logisticName: method.trim() || null } });
        setBusy(false);
        if (!res.ok) return setMsg({ error: res.error, fe: res.fieldErrors });
        setMsg({ success: 'Dispatch settings saved.' });
        router.refresh();
      }}
    >
      <div className="w-40"><TextField label="CJ warehouse country" name="fromCountryCode" value={from} maxLength={2} onChange={(e) => setFrom(e.target.value.toUpperCase())} error={msg.fe?.fromCountryCode} hint="e.g. CN" required /></div>
      <div className="min-w-56 flex-1"><TextField label="CJ shipping method" name="logisticName" value={method} onChange={(e) => setMethod(e.target.value)} error={msg.fe?.logisticName} hint="Leave empty to use the cheapest method CJ quotes for each order." /></div>
      <button className="fk-btn-primary" disabled={busy} type="submit">{busy ? 'Saving…' : 'Save dispatch settings'}</button>
      <div className="basis-full"><FormMessage error={msg.error} success={msg.success} /></div>
    </form>
  );
}

type SupplierOrderView = { status: string; statusLabel: string; externalId: string | null; sandbox: boolean; logisticName: string | null; trackingNumber: string | null; lastError: string | null; attempts: number; approvedByName: string | null; rejectedByName: string | null; rejectReason: string | null; supplierPaidAt: string | null };

/** Admin approval panel for one order. Nothing reaches CJ until "Approve and send to CJ" is pressed. */
export function CjOrderPanel({ orderId, canApprove, block, mode, paysSupplier, supplierOrder }: { orderId: string; canApprove: boolean; block: string | null; mode: 'sandbox' | 'live'; paysSupplier: boolean; supplierOrder: SupplierOrderView | null }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [rejecting, setRejecting] = useState(false);
  const [msg, setMsg] = useState<{ error?: string; success?: string }>({});
  async function act(action: 'approve' | 'reject' | 'retry' | 'sync') {
    if (action === 'approve' && !window.confirm(mode === 'live' ? 'Send this order to CJdropshipping as a REAL supplier order?' : 'Send this order to the CJdropshipping SANDBOX (simulated)?')) return;
    setBusy(action); setMsg({});
    const res = await api<unknown>(`/orders/${orderId}/cj`, { json: action === 'reject' ? { action, reason } : { action } });
    setBusy(null);
    if (!res.ok) { setMsg({ error: res.error }); router.refresh(); return; }
    setMsg({ success: action === 'approve' ? 'Approved and sent to CJ.' : action === 'reject' ? 'Rejected: not sent to CJ.' : action === 'retry' ? 'Sent again.' : 'Status updated from CJ.' });
    setRejecting(false);
    router.refresh();
  }
  const so = supplierOrder;
  return (
    <div className="space-y-3 text-sm" data-testid="cj-order-panel">
      <p>
        <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${mode === 'live' ? 'bg-red-100 text-red-800' : 'bg-amber-100 text-amber-900'}`}>{mode === 'live' ? 'LIVE CJ orders' : 'CJ SANDBOX (simulated)'}</span>{' '}
        Ships directly to the customer. {paysSupplier ? (mode === 'live' ? 'The CJ balance is charged after approval.' : 'Supplier payment is simulated by CJ.') : 'The supplier is not paid automatically: pay in your CJ account.'}
      </p>
      {so ? (
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
          <dt className="text-stone-500">Status</dt><dd className="font-semibold" data-testid="cj-order-status">{so.statusLabel}{so.sandbox ? ' · sandbox' : ''}</dd>
          {so.externalId && <><dt className="text-stone-500">CJ order</dt><dd>{so.externalId}</dd></>}
          {so.logisticName && <><dt className="text-stone-500">Method</dt><dd>{so.logisticName}</dd></>}
          {so.trackingNumber && <><dt className="text-stone-500">Tracking</dt><dd>{so.trackingNumber}</dd></>}
          {so.approvedByName && <><dt className="text-stone-500">Approved by</dt><dd>{so.approvedByName}</dd></>}
          {so.rejectedByName && <><dt className="text-stone-500">Rejected by</dt><dd>{so.rejectedByName}: {so.rejectReason}</dd></>}
          {so.lastError && <><dt className="text-stone-500">Last error</dt><dd className="text-red-700">{so.lastError} (attempt {so.attempts})</dd></>}
        </dl>
      ) : (
        <p className="font-semibold text-flicker-indigo" data-testid="cj-order-status">Awaiting admin approval: not sent to CJ.</p>
      )}
      {block && !so && <p className="text-amber-800">{block}</p>}
      {canApprove ? (
        <div className="flex flex-wrap gap-2">
          {!so && <button type="button" className="fk-btn-primary" disabled={!!busy || !!block} onClick={() => act('approve')}>{busy === 'approve' ? 'Sending to CJ…' : 'Approve and send to CJ'}</button>}
          {(!so || (so.status === 'FAILED' && !so.externalId)) && <button type="button" className="fk-btn-secondary" disabled={!!busy} onClick={() => setRejecting((v) => !v)}>Reject</button>}
          {so && (so.status === 'FAILED' || (so.status === 'SUBMITTED' && paysSupplier && !so.supplierPaidAt)) && <button type="button" className="fk-btn-secondary" disabled={!!busy} onClick={() => act('retry')}>{busy === 'retry' ? 'Retrying…' : so.status === 'FAILED' ? 'Retry sending' : 'Retry supplier payment'}</button>}
          {so && ['SUBMITTED', 'PAID', 'SHIPPED'].includes(so.status) && <button type="button" className="fk-btn-secondary" disabled={!!busy} onClick={() => act('sync')}>{busy === 'sync' ? 'Checking CJ…' : 'Update status from CJ'}</button>}
        </div>
      ) : <p className="text-xs text-stone-500">Only a Super Admin or Admin can approve supplier orders.</p>}
      {rejecting && (
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-56 flex-1"><TextField label="Reason for rejecting" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} /></div>
          <button type="button" className="fk-btn-secondary" disabled={!!busy || reason.trim().length < 3} onClick={() => act('reject')}>{busy === 'reject' ? 'Rejecting…' : 'Confirm rejection'}</button>
        </div>
      )}
      <FormMessage error={msg.error} success={msg.success} />
    </div>
  );
}

export function CjOrdersSyncButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ error?: string; success?: string }>({});
  return (
    <div className="space-y-2">
      <button type="button" className="fk-btn-secondary" disabled={busy} onClick={async () => {
        setBusy(true); setMsg({});
        const res = await api<{ checked: number; changed: number; failed: { orderNumber: string; error: string }[] }>('/cj/orders/sync', { method: 'POST' });
        setBusy(false);
        if (!res.ok) return setMsg({ error: res.error });
        setMsg({ success: `Checked ${res.data.checked} CJ order(s); ${res.data.changed} updated.`, error: res.data.failed.length ? res.data.failed.map((f) => `${f.orderNumber}: ${f.error}`).join('; ') : undefined });
        router.refresh();
      }}>{busy ? 'Checking CJ…' : 'Update CJ order statuses and tracking'}</button>
      <FormMessage error={msg.error} success={msg.success} />
    </div>
  );
}

/** Runs one real CJ catalogue request and shows CJ's own answer (success with sample names, or the error). */
export function CjTestButton() {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ error?: string; success?: string }>({});
  return (
    <div className="space-y-2">
      <button
        type="button"
        className="fk-btn-secondary"
        disabled={busy}
        data-testid="cj-test"
        onClick={async () => {
          setBusy(true); setMsg({});
          const res = await api<{ ok: true; total: number; sample: string[] } | { ok: false; error: string }>('/cj/test', { method: 'POST' });
          setBusy(false);
          if (!res.ok) return setMsg({ error: res.error });
          const d = res.data;
          if (!d.ok) return setMsg({ error: `Not working: ${d.error}` });
          setMsg({ success: `Connected to CJdropshipping. A test search found ${d.total.toLocaleString('en-GB')} product(s)${d.sample.length ? `, for example: ${d.sample.join('; ')}` : ''}.` });
        }}
      >
        {busy ? 'Testing…' : 'Test CJ connection'}
      </button>
      <FormMessage error={msg.error} success={msg.success} />
    </div>
  );
}

/** Switch for automatic supplier ordering (Super Admin / Admin). */
export function CjAutoOrderSwitch({ autoOrder }: { autoOrder: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ error?: string; success?: string }>({});
  return (
    <div className="space-y-2">
      <button
        type="button"
        className={autoOrder ? 'fk-btn-secondary' : 'fk-btn-primary'}
        disabled={busy}
        data-testid="cj-auto-toggle"
        onClick={async () => {
          setBusy(true); setMsg({});
          const res = await api('/cj/settings', { method: 'PUT', json: { autoOrder: !autoOrder } });
          setBusy(false);
          if (!res.ok) return setMsg({ error: res.error });
          setMsg({ success: !autoOrder ? 'Automatic supplier ordering is on.' : 'Automatic supplier ordering is off: paid orders wait for an admin.' });
          router.refresh();
        }}
      >
        {busy ? 'Saving…' : autoOrder ? 'Turn off automatic ordering' : 'Turn on automatic ordering'}
      </button>
      <FormMessage error={msg.error} success={msg.success} />
    </div>
  );
}
