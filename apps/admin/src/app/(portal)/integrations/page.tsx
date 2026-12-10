import Link from 'next/link';
import { AddCredential, CredentialActions, ProviderControls, type ProviderOption } from '@/components/CredentialManager';
import TurnstileCheck from '@/components/TurnstileCheck';
import { Notice, PageHeader, TableWrap } from '@/components/ui';
import { requireAdmin } from '@/lib/auth/current';
import { can } from '@/lib/auth/permissions';
import { formatDate } from '@/lib/format';
import { listCredentials, providerOverview, securityStatus, type CredentialStatus } from '@/server/credentials';
import { getIntegrations, type Integration } from '@/server/operations';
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

const FROM: Record<string, string> = { admin: 'Saved here', 'admin-inactive': 'Saved here (switched off)', environment: 'Coolify variable', missing: 'Missing' };

function Pill({ s }: { s: keyof typeof CRED_STATUS }) {
  return <span className={`inline-flex shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${CRED_STATUS[s].cls}`} data-status={s}>{CRED_STATUS[s].label}</span>;
}

export default async function IntegrationsPage() {
  const admin = await requireAdmin('integrations:manage');
  const [credentials, providers, items] = await Promise.all([listCredentials(), providerOverview(), getIntegrations()]);
  const security = securityStatus();
  const options: ProviderOption[] = PROVIDERS.map((p) => ({ key: p.key, serviceName: p.serviceName, category: p.category, fixedEnvironment: p.fixedEnvironment ?? null, fields: p.fields.map((f) => ({ name: f.name, label: f.label, type: f.type, hint: f.hint })) }));
  const other = credentials.filter((c) => !c.known);

  return (
    <>
      <PageHeader
        title="API & Integrations"
        description="Securely manage the keys and passwords the platform uses to talk to payment, supplier, email, security and shipping services. Values are encrypted before they are stored and are never shown again after saving: only the last few characters are displayed. Saving a credential does not mark an integration as connected; Test connection checks it with the provider."
        actions={<AddCredential providers={options} keyReady={security.encryption.ready} />}
      />

      <div className="mb-6 space-y-3">
        {security.encryption.ready ? (
          <Notice><span data-testid="encryption-status">Encryption: on</span> (AES-256-GCM, key {security.encryption.keyId} from the server environment). Saved credentials are used by the Storefront and Admin servers within 30 seconds; they take precedence over Coolify variables with the same purpose.</Notice>
        ) : (
          <Notice tone="warn"><span data-testid="encryption-status">Encryption key missing: credentials cannot be saved.</span> {security.encryption.reason} Set the same CREDENTIALS_ENCRYPTION_KEY (e.g. <code>openssl rand -base64 32</code>) on BOTH the Storefront and Admin services in Coolify and redeploy. Coolify variables keep working meanwhile.</Notice>
        )}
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
              <Pill s={p.status} />
            </div>
            <p className="text-sm text-stone-700">{p.summary}</p>
            <dl className="divide-y divide-stone-100 text-sm">
              {p.fields.map((f) => (
                <div key={f.name} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                  <dt className="text-stone-700">{f.label}{f.required ? '' : ' (optional)'}</dt>
                  <dd className="flex items-center gap-2 text-xs">
                    {f.masked && f.from !== 'environment' && <code className="rounded bg-stone-100 px-1.5 py-0.5">{f.masked}</code>}
                    <span className={f.from === 'missing' && f.required ? 'font-semibold text-flicker-orange-deep' : 'text-stone-500'}>{FROM[f.from]}</span>
                  </dd>
                </div>
              ))}
            </dl>
            {p.missing.length > 0 && <p className="text-sm text-flicker-orange-deep">Missing for {p.environmentLabel}: {p.missing.join(', ')}.</p>}
            {p.lastTest && <p className={`text-sm ${p.lastTest.ok ? 'text-emerald-700' : 'text-[#9a4528]'}`}>Last test {formatDate(p.lastTest.at)}: {p.lastTest.message}</p>}
            <ProviderControls provider={p.key} environment={p.environment} fixedEnvironment={p.fixedEnvironment} testable={p.testable} />
          </li>
        ))}
      </ul>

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
              <td className="min-w-48"><CredentialActions id={c.id} label={`${c.serviceName} ${c.label} (${c.environmentLabel})`} description={c.description} isActive={c.isActive} /></td>
            </tr>
          ))}
        </tbody>
      </TableWrap>
      {other.length > 0 && <p className="mt-2 text-xs text-stone-500">Credentials for other services (e.g. couriers) are stored securely for their integrations; there is no automatic connection test for them yet.</p>}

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
