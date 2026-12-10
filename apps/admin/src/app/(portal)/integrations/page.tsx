import Link from 'next/link';
import { AddCredential, FieldEditor, StorefrontKeyCheck, CredentialActions, ProviderControls, TestEmail, type LinkOption, type ProviderOption } from '@/components/CredentialManager';
import { CourierForm } from '@/components/ShippingSettingsForms';
import { SupplierForm } from '@/components/SupplierForms';
import TurnstileCheck from '@/components/TurnstileCheck';
import { Notice, PageHeader, TableWrap } from '@/components/ui';
import { requireAdmin } from '@/lib/auth/current';
import { can } from '@/lib/auth/permissions';
import { formatDate } from '@/lib/format';
import { listCredentials, providerOverview, securityStatus, type CredentialStatus } from '@/server/credentials';
import { getIntegrations, type Integration } from '@/server/operations';
import { listCouriers, listZones } from '@/server/shipping';
import { listSuppliers } from '@/server/suppliers';
import { CJ_SUPPLIER_NAME } from '@/server/cj';
import { PROVIDERS } from '@flicker/db/credentials';

export const metadata = { title: 'API & Integrations' };
export const dynamic = 'force-dynamic';

const STATUS: Record<Integration['status'], { label: string; cls: string }> = {
  active: { label: 'Active', cls: 'bg-emerald-50 text-emerald-800' },
  inactive: { label: 'Off', cls: 'bg-stone-100 text-stone-700' },
  manual: { label: 'Manual', cls: 'bg-flicker-grey text-flicker-indigo' },
  'not-configured': { label: 'Not configured', cls: 'bg-flicker-orange-light text-flicker-orange-deep' },
};

const CRED_STATUS: Record<CredentialStatus | 'MISSING', { label: string; cls: string }> = {
  CONNECTED: { label: 'Connected', cls: 'bg-emerald-50 text-emerald-800' },
  FAILED: { label: 'Failed', cls: 'bg-red-50 text-red-800' },
  CONFIGURED: { label: 'Configured', cls: 'bg-flicker-grey text-flicker-indigo' },
  INACTIVE: { label: 'Inactive', cls: 'bg-stone-100 text-stone-600' },
  MISSING: { label: 'Missing credentials', cls: 'bg-flicker-orange-light text-flicker-orange-deep' },
};

const FROM: Record<string, string> = { admin: 'Saved here', 'admin-inactive': 'Saved here (switched off)', environment: 'Coolify variable', implied: 'Set by', missing: 'Missing' };

/** Where each part of a courier or supplier integration stands in the platform today (no invented capabilities). */
const TURNSTILE_FORMS = 'Admin sign-in; Storefront sign-in, registration, password reset (request and new password), checkout, product reviews and order tracking';

function Pill({ s }: { s: keyof typeof CRED_STATUS }) {
  return <span className={`inline-flex shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${CRED_STATUS[s].cls}`} data-status={s}>{CRED_STATUS[s].label}</span>;
}

export default async function IntegrationsPage() {
  const admin = await requireAdmin('integrations:manage');
  const [credentials, providers, items, suppliers, couriers, zones] = await Promise.all([listCredentials(), providerOverview(), getIntegrations(), listSuppliers(), listCouriers(), listZones()]);
  const canShipping = can(admin.role, 'shipping:manage');
  const links: LinkOption[] = [
    ...suppliers.filter((x) => x.name !== CJ_SUPPLIER_NAME).map((x) => ({ key: `supplier:${x.id}`, name: x.name, kind: 'supplier' as const })),
    ...couriers.map((x) => ({ key: `courier:${x.id}`, name: x.name, kind: 'courier' as const })),
  ];
  const linkedCount = (key: string) => credentials.filter((c) => c.provider === key).length;
  const cj = providers.find((p) => p.key === 'cj');
  const rates = items.find((i) => i.name.startsWith('Exchange rates'));
  const activeZones = zones.filter((z) => z.isActive);
  const security = securityStatus();
  const options: ProviderOption[] = PROVIDERS.map((p) => ({ key: p.key, serviceName: p.serviceName, category: p.category, fixedEnvironment: p.fixedEnvironment ?? null, fields: p.fields.map((f) => ({ name: f.name, label: f.label, type: f.type, hint: f.hint, display: f.display, choices: f.choices })) }));
  const other = credentials.filter((c) => !c.known);

  return (
    <>
      <PageHeader
        title="API & Integrations"
        description="Securely manage the keys and passwords the platform uses to talk to payment, supplier, email, security and shipping services. Values are encrypted before they are stored and are never shown again after saving: only the last few characters are displayed. Saving a credential does not mark an integration as connected; Test connection checks it with the provider."
        actions={<AddCredential providers={options} links={links} keyReady={security.encryption.ready} keyProblem={security.encryption.ready ? null : security.encryption.reason} />}
      />

      <div className="mb-6 space-y-3">
        {security.encryption.ready ? (
          <Notice><span data-testid="encryption-status">Encryption: on</span> (AES-256-GCM, key {security.encryption.keyId} from the server environment). Saved credentials are used by the Storefront and Admin servers within 30 seconds; they take precedence over Coolify variables with the same purpose.</Notice>
        ) : (
          <Notice tone="warn"><span data-testid="encryption-status">Encryption key missing: credentials cannot be saved.</span> {security.encryption.reason} Set the same CREDENTIALS_ENCRYPTION_KEY (e.g. <code>openssl rand -base64 32</code>) on BOTH the Storefront and Admin services in Coolify and redeploy. Coolify variables keep working meanwhile.</Notice>
        )}
        {security.encryption.ready && <StorefrontKeyCheck adminKeyId={security.encryption.keyId} />}
        {security.overlay.error && <Notice tone="warn">Saved credentials could not be refreshed: {security.overlay.error}</Notice>}
      </div>

      <h2 className="mb-3 text-lg font-semibold text-flicker-indigo">Integrations</h2>
      <ul className="mb-8 grid gap-4 xl:grid-cols-2" data-testid="credential-providers">
        {providers.map((p) => (
          <li key={p.key} className="fk-card space-y-3" data-provider={p.key} data-provider-status={p.status}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-semibold text-flicker-indigo">{p.serviceName}</h3>
                <p className="text-xs text-stone-500">{p.categoryLabel} · uses {p.environmentLabel} credentials{p.fixedEnvironment ? ' (fixed)' : ''}</p>
              </div>
              {p.enabled ? <Pill s={p.status} /> : <span className="inline-flex shrink-0 rounded-full bg-stone-100 px-2.5 py-0.5 text-xs font-semibold text-stone-600" data-status="SWITCHED_OFF">Switched off</span>}
            </div>
            <p className="text-sm text-stone-700">{p.summary}</p>
            <dl className="divide-y divide-stone-100 text-sm">
              {p.fields.map((f) => (
                <div key={f.name} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                  <dt className="text-stone-700">{f.label}{f.required ? '' : ' (optional)'}</dt>
                  <dd className="flex flex-wrap items-center justify-end gap-2 text-xs">
                    {f.masked && f.from !== 'implied' && <code className="rounded bg-stone-100 px-1.5 py-0.5 [overflow-wrap:anywhere]" data-field={`${p.key}.${f.name}`}>{f.masked}</code>}
                    <span className={f.from === 'missing' && f.required ? 'font-semibold text-flicker-orange-deep' : 'text-stone-500'}>{FROM[f.from]}{f.impliedBy ? ` ${f.impliedBy}` : ''}</span>
                    {f.from !== 'implied' && <FieldEditor provider={p.key} serviceName={p.serviceName} category={p.category} environment={p.environment} keyReady={security.encryption.ready} field={f} />}
                  </dd>
                </div>
              ))}
            </dl>
            {p.missing.length > 0 && <p className="text-sm text-flicker-orange-deep">Missing for {p.environmentLabel}: {p.missing.join(', ')}.</p>}
            {p.lastTest && <p className={`text-sm ${p.lastTest.ok ? 'text-emerald-700' : 'text-[#9a4528]'}`}>Last test {formatDate(p.lastTest.at)}: {p.lastTest.message}</p>}
            {p.key === 'turnstile' && <p className="text-xs text-stone-600">{p.enabled ? 'Verified on: ' : 'Switched off: no challenge on '}{TURNSTILE_FORMS}. {p.enabled ? 'Works once both keys are set; switching off keeps the keys.' : 'Switch on to protect these forms again.'}</p>}
            {p.key === 'mpgs' && <p className="text-xs text-stone-600">Real card payments stay disabled: only the MPGS test gateway is used, live merchant profiles are refused, and test payments never unlock dispatch.</p>}
            {p.key === 'smtp' && <TestEmail />}
            <ProviderControls provider={p.key} environment={p.environment} fixedEnvironment={p.fixedEnvironment} testable={p.testable} switchable={p.switchable} enabled={p.enabled} />
          </li>
        ))}
      </ul>

      <section className="mb-8 space-y-4" aria-labelledby="resellers" data-testid="resellers">
        <h2 id="resellers" className="text-lg font-semibold text-flicker-indigo">Resellers and suppliers ({suppliers.length})</h2>
        <p className="text-sm text-stone-600">Add, edit, switch on or off each reseller and attach its API credentials (Add a Credential → Supplier / reseller). CJdropshipping has a full API integration (catalogue import, stock and price sync, orders and tracking); other suppliers are managed by hand until an integration for their API is built.</p>
        <ul className="space-y-4">
          {suppliers.map((x) => {
            const isCj = x.name === CJ_SUPPLIER_NAME;
            return (
              <li key={x.id} className="fk-card space-y-2" data-supplier={x.name}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="font-semibold text-flicker-indigo">{x.name}</h3>
                    <p className="text-xs text-stone-500">{x._count.products} product(s) · {x._count.shipments} parcel(s) · {isCj ? `API credentials: CJdropshipping card above${cj ? ` (${cj.enabled ? CRED_STATUS[cj.status].label : 'switched off'})` : ''}` : `${linkedCount(`supplier:${x.id}`)} credential(s) saved`}</p>
                  </div>
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${x.isActive ? 'bg-emerald-50 text-emerald-800' : 'bg-stone-100 text-stone-600'}`}>{x.isActive ? 'Enabled' : 'Disabled'}</span>
                </div>
                <p className="text-sm text-stone-700">{isCj ? <>Catalogue, inventory and orders through CJ API 2.0 · <Link className="fk-link" href="/cj">Open CJdropshipping</Link></> : 'Catalogue, inventory and orders: manual (link products to this supplier on the product page; no API integration for this supplier yet).'}</p>
                {canShipping && <details><summary className="cursor-pointer text-sm font-medium text-flicker-indigo">Edit, enable or disable</summary><div className="mt-3"><SupplierForm initial={{ id: x.id, name: x.name, contactName: x.contactName ?? '', email: x.email ?? '', phone: x.phone ?? '', notes: x.notes ?? '', isActive: x.isActive }} /></div></details>}
              </li>
            );
          })}
        </ul>
        {canShipping && <details className="fk-card"><summary className="cursor-pointer text-sm font-semibold text-flicker-indigo">Add a reseller or supplier</summary><div className="mt-3"><SupplierForm /></div></details>}
      </section>

      <section className="mb-8 space-y-4" aria-labelledby="couriers" data-testid="couriers">
        <h2 id="couriers" className="text-lg font-semibold text-flicker-indigo">Couriers and shipping rates ({couriers.length})</h2>
        <p className="text-sm text-stone-600">
          Checkout prices delivery from {activeZones.length} active zone(s) ({activeZones.filter((z) => z.kind === 'DOMESTIC').length} Nigerian, {activeZones.filter((z) => z.kind === 'INTERNATIONAL').length} international) with weight bands; zones, methods and rates are configured on <Link className="fk-link" href="/shipping">Shipping</Link>.
          Tracking links come from each courier’s tracking address. Courier API credentials can be stored here (Add a Credential → Courier); no courier rate or tracking API is connected yet, so they are not used automatically.
        </p>
        <ul className="space-y-4">
          {couriers.map((c) => (
            <li key={c.id} className="fk-card space-y-2" data-courier={c.name}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="font-semibold text-flicker-indigo">{c.name}</h3>
                  <p className="text-xs text-stone-500">{c.scope === 'BOTH' ? 'Domestic and international' : c.scope === 'DOMESTIC' ? 'Domestic' : 'International'} · tracking {c.trackingUrlTemplate ? 'link set' : 'link not set'} · {linkedCount(`courier:${c.id}`)} credential(s) saved</p>
                </div>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${c.isActive ? 'bg-emerald-50 text-emerald-800' : 'bg-stone-100 text-stone-600'}`}>{c.isActive ? 'Enabled' : 'Disabled'}</span>
              </div>
              {canShipping && <details><summary className="cursor-pointer text-sm font-medium text-flicker-indigo">Edit, enable or disable</summary><div className="mt-3"><CourierForm initial={{ id: c.id, name: c.name, scope: c.scope, trackingUrlTemplate: c.trackingUrlTemplate ?? '', notes: c.notes ?? '', isActive: c.isActive }} /></div></details>}
            </li>
          ))}
        </ul>
        {canShipping && <details className="fk-card"><summary className="cursor-pointer text-sm font-semibold text-flicker-indigo">Add a courier</summary><div className="mt-3"><CourierForm /></div></details>}
      </section>

      {rates && (
        <section className="fk-card mb-8 space-y-2" aria-labelledby="rates" data-testid="exchange-rates" data-status={rates.status}>
          <div className="flex items-start justify-between gap-3">
            <h2 id="rates" className="text-lg font-semibold text-flicker-indigo">{rates.name}</h2>
            <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS[rates.status].cls}`}>{STATUS[rates.status].label}</span>
          </div>
          <p className="text-sm text-stone-700">{rates.detail}</p>
          <Link className="fk-link text-sm" href="/currency">Exchange-rate settings</Link>
        </section>
      )}

      <h2 className="mb-3 text-lg font-semibold text-flicker-indigo">Saved credentials</h2>
      <TableWrap caption="Saved credentials (values are encrypted and never shown)">
        <thead><tr><th scope="col">Service</th><th scope="col">Category</th><th scope="col">Credential</th><th scope="col">Environment</th><th scope="col">Status</th><th scope="col">Key</th><th scope="col">Last change</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
        <tbody className="divide-y divide-stone-100" data-testid="credential-list">
          {credentials.length === 0 && <tr><td colSpan={8} className="text-stone-500">No credentials saved yet. Integrations use the Coolify variables until you add one.</td></tr>}
          {credentials.map((c) => (
            <tr key={c.id} data-credential={`${c.provider}:${c.environment}:${c.name}`}>
              <td className="font-medium">{c.serviceName}{c.description && <span className="block text-xs font-normal text-stone-500">{c.description}</span>}</td>
              <td className="text-stone-600">{c.categoryLabel}</td>
              <td>{c.label}<span className="block text-xs text-stone-500">{c.typeLabel}</span></td>
              <td>{c.environmentLabel}</td>
              <td><Pill s={c.status} />{(c.statusNote || c.testMessage) && <span className="mt-1 block max-w-xs text-xs text-stone-500">{c.testMessage ?? c.statusNote}</span>}</td>
              <td><code className="rounded bg-stone-100 px-1.5 py-0.5 text-xs" data-testid="masked">{c.masked}</code></td>
              <td className="whitespace-nowrap text-xs text-stone-600">{formatDate(c.valueUpdatedAt)}<span className="block">{c.updatedByName}</span></td>
              <td className="min-w-48"><CredentialActions id={c.id} label={`${c.serviceName} ${c.label} (${c.environmentLabel})`} description={c.description} isActive={c.isActive} visible={c.visible} current={c.visible ? c.masked : ''} choices={c.choices} /></td>
            </tr>
          ))}
        </tbody>
      </TableWrap>
      {other.length > 0 && <p className="mt-2 text-xs text-stone-500">Credentials for suppliers, couriers and other services are stored securely and available to server-side integrations; there is no automatic connection test for them yet.</p>}

      {can(admin.role, 'settings:view') && (
        <>
          <h2 className="mb-3 mt-10 text-lg font-semibold text-flicker-indigo">Integration status</h2>
          <ul className="grid gap-4 lg:grid-cols-2" data-testid="integrations">
            {items.map((i) => (
              <li key={i.name} className="fk-card space-y-2" data-status={i.status}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-semibold text-flicker-indigo">{i.name}</h3>
                    <p className="text-xs text-stone-500">{i.kind}</p>
                  </div>
                  <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS[i.status].cls}`}>{STATUS[i.status].label}</span>
                </div>
                <p className="text-sm text-stone-700 [overflow-wrap:anywhere]">{i.detail}</p>
                {i.href && <Link className="fk-link text-sm" href={i.href}>Open</Link>}
              </li>
            ))}
          </ul>
          <TurnstileCheck />
        </>
      )}
    </>
  );
}
