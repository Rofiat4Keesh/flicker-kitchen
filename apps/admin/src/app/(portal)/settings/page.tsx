import { headers } from 'next/headers';
import { Notice, PageHeader } from '@/components/ui';
import { ROLE_LABELS, ROLES } from '@/lib/auth/permissions';
import { cookieSecureFor } from '@/lib/config';
import { requireAdmin } from '@/lib/auth/current';
import { getSystemStatus } from '@/server/system';

export const metadata = { title: 'Settings' };

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 py-3 sm:grid-cols-3">
      <dt className="text-sm font-medium text-stone-600">{label}</dt>
      <dd className="text-sm text-stone-900 sm:col-span-2">{children}</dd>
    </div>
  );
}

export default async function SettingsPage() {
  await requireAdmin('settings:view');
  const s = await getSystemStatus();
  const secure = cookieSecureFor({ headers: await headers() });
  const count = (role: string, active: boolean) => s.admins.find((a) => a.role === role && a.isActive === active)?._count._all ?? 0;
  return (
    <>
      <PageHeader title="Settings" description="Super Admin only. Read-only system status — configuration is changed by DevOps through server environment variables." />
      <div className="grid gap-6 xl:grid-cols-2">
        <section className="fk-card" aria-labelledby="storage">
          <h2 id="storage" className="text-lg font-semibold text-flicker-indigo">Image storage</h2>
          <dl className="divide-y divide-stone-100">
            <Row label="Upload directory">{s.uploadDir || '—'}{!s.uploadDirConfigured && <span className="ml-2 text-xs text-[#9a4528]">(UPLOAD_DIR not set — development fallback)</span>}</Row>
            <Row label="Writable">{s.uploadWritable ? 'Yes' : <span className="text-[#9a4528]">No — {s.uploadError}</span>}</Row>
            <Row label="Max image size">{s.maxUploadMb} MB</Row>
          </dl>
        </section>
        <section className="fk-card" aria-labelledby="security">
          <h2 id="security" className="text-lg font-semibold text-flicker-indigo">Security</h2>
          <dl className="divide-y divide-stone-100">
            <Row label="Session lifetime">{s.sessionTtlHours} hours</Row>
            <Row label="Secure cookies">{secure ? 'Yes (this visit uses HTTPS)' : <span className="text-[#9a4528]">No: this visit uses plain http://. Use HTTPS (a real domain) for production.</span>}</Row>
            <Row label="Active sessions">{s.activeSessions}</Row>
            <Row label="Admin users">{ROLES.map((r) => `${count(r, true)} ${ROLE_LABELS[r]}`).join(' · ')} · {ROLES.reduce((n, r) => n + count(r, false), 0)} deactivated</Row>
          </dl>
        </section>
        <section className="fk-card" aria-labelledby="ops">
          <h2 id="ops" className="text-lg font-semibold text-flicker-indigo">Operations</h2>
          <dl className="divide-y divide-stone-100">
            <Row label="Low-stock threshold">{s.lowStockThreshold} units</Row>
            <Row label="Environment">{s.nodeEnv}</Row>
            <Row label="Live payments">Disabled — requires management approval</Row>
          </dl>
        </section>
        <div><Notice>Payment provider keys, supplier integrations and shipping rates are not configured in this release.</Notice></div>
      </div>
    </>
  );
}
