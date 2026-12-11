import { headers } from 'next/headers';
import Link from 'next/link';
import ShopConnectionCheck from '@/components/ShopConnectionCheck';
import ShopImageCheck from '@/components/ShopImageCheck';
import { Notice, PageHeader } from '@/components/ui';
import { ROLE_LABELS, ROLES } from '@/lib/auth/permissions';
import { cookieSecureFor } from '@/lib/config';
import { requireAdmin } from '@/lib/auth/current';
import { getSystemStatus } from '@/server/system';
import { PAYMENT_DISABLED_TEXT, paymentConfig, testDispatchAllowed } from '@flicker/db/payments';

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
  const pay = paymentConfig();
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
        <section className="fk-card space-y-3" aria-labelledby="catalogue">
          <h2 id="catalogue" className="text-lg font-semibold text-flicker-indigo">Shop visibility check</h2>
          <dl className="divide-y divide-stone-100">
            <Row label="Products in the shop">{s.catalogue.active} Active{s.catalogue.draft > 0 && <> · <Link className="fk-link" href="/products?status=DRAFT">{s.catalogue.draft} Draft (not in the shop)</Link></>}{s.catalogue.archived > 0 && <> · {s.catalogue.archived} Archived</>}</Row>
            <Row label="Active without images">{s.catalogue.activeWithoutImages === 0 ? 'None' : <span className="text-[#9a4528]">{s.catalogue.activeWithoutImages} (shown with a “photo coming soon” tile)</span>}</Row>
            <Row label="Image files">{s.catalogue.missingFileCount === 0 ? `All ${s.catalogue.checkedImages} recent image files found` : <span className="text-[#9a4528]">{s.catalogue.missingFileCount} of {s.catalogue.checkedImages} image files are missing from this server&apos;s upload volume: {s.catalogue.missingFiles.map((m, i) => <span key={m.url}>{i > 0 && ', '}<Link className="fk-link" href={`/products/${m.productId}`}>{m.productName}</Link></span>)}. Re-upload them (Replace) on the product page.</span>}</Row>
          </dl>
          <div className="mb-4"><ShopConnectionCheck admin={s.catalogue.snapshot} /></div>
          <ShopImageCheck url={s.catalogue.sampleImageUrl} />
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
            <Row label={pay.enabled && !pay.testMode ? 'MPGS card payments (LIVE)' : 'MPGS card payments (test mode)'}><span data-testid="mpgs-status">{pay.enabled ? `Ready: ${pay.testMode ? 'TEST' : 'LIVE'} merchant ${pay.merchantId} on ${new URL(pay.gatewayUrl).host} (API version ${pay.apiVersion}). Customers see "Pay now" (${pay.testMode ? 'test mode, no real money' : 'real payments'}).${pay.notificationSecret ? ' Notifications on.' : ' Notifications off (optional: set MPGS_NOTIFICATION_SECRET).'}` : `Not active. ${PAYMENT_DISABLED_TEXT[pay.reason]}${pay.detail ? ` ${pay.detail}` : ''} To switch on: set MPGS_MERCHANT_ID and MPGS_API_PASSWORD from your acquiring bank's MPGS profile on both services (a TEST… merchant ID runs in test mode; a live merchant ID also needs MPGS_GATEWAY_URL, the bank's …gateway.mastercard.com address). Optional: MPGS_NOTIFICATION_SECRET with the notification URL /api/payments/mpgs/notification.`}</span></Row>
            <Row label="Dispatch rule">Parcels leave only after MPGS confirms the payment.{testDispatchAllowed() ? ' Test-mode payments may be dispatched (PAYMENTS_ALLOW_TEST_DISPATCH=true: staging only).' : ' Test-mode payments never unlock dispatch.'}</Row>
            <Row label="Live payments">Disabled: only MPGS TEST merchant profiles are accepted until management approves live payments. MPGS is the only payment provider.</Row>
          </dl>
        </section>
        <div><Notice>Live payment keys, supplier integrations and international courier rates are not configured in this release.</Notice></div>
      </div>
    </>
  );
}
