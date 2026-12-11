import { turnstileEnabled, turnstileSiteKey, turnstileSwitchedOff } from '@flicker/db/turnstile';
import { adminRecipients } from '@flicker/db/email';
import { smtpPublicSummary, smtpStatus } from '@flicker/db/smtp';
import { prisma, type PaymentStatus, type Prisma } from '@flicker/db';
import { paymentConfig, PAYMENT_DISABLED_TEXT, testDispatchAllowed } from '@flicker/db/payments';
import { autoSourceLabel, getAutoStatus, getCurrencySetting } from '@flicker/db/rates';
import type { AdminRole } from '@flicker/db';
import { can, type Permission } from '../lib/auth/permissions';
import { config } from '../lib/config';
import { getSystemStatus } from './system';
import { cjConfigured, cjLinkedCount, getCjSettings } from './cj';
import { automationConfigured, lastAutomationRun } from './automation';
import { cjOrderCounts, cjOrderMode, cjShipTo, cjSupplierPaymentsEnabled } from './cj-orders';

// ---------------------------------------------------------------------------
// Payments: every MPGS payment attempt recorded by the Storefront (read-only).
// ---------------------------------------------------------------------------

export const PAYMENT_STATUSES: PaymentStatus[] = ['PENDING', 'SUCCESSFUL', 'FAILED', 'REFUNDED'];
export const PAYMENTS_PAGE_SIZE = 50;

export async function listPayments(q: { status?: string | null; page: number }) {
  const status = PAYMENT_STATUSES.find((s) => s === q.status) ?? null;
  const where: Prisma.PaymentTransactionWhereInput = status ? { status } : {};
  const [total, items, byStatus] = await Promise.all([
    prisma.paymentTransaction.count({ where }),
    prisma.paymentTransaction.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (q.page - 1) * PAYMENTS_PAGE_SIZE,
      take: PAYMENTS_PAGE_SIZE,
      select: { id: true, provider: true, reference: true, status: true, amountMinor: true, currency: true, testMode: true, gatewayResponse: true, channel: true, verifiedAt: true, createdAt: true, order: { select: { id: true, orderNumber: true, paymentStatus: true } } },
    }),
    prisma.paymentTransaction.groupBy({ by: ['status'], _count: { _all: true } }),
  ]);
  return {
    status,
    total,
    items,
    counts: Object.fromEntries(byStatus.map((b) => [b.status, b._count._all])) as Record<string, number>,
    page: q.page,
    pageCount: Math.max(1, Math.ceil(total / PAYMENTS_PAGE_SIZE)),
  };
}

/** Gateway status without secrets (merchant ID is shown; it is not a secret). */
export function gatewayStatus() {
  const pay = paymentConfig();
  return pay.enabled
    ? { enabled: true as const, live: !pay.testMode, text: `Ready: ${pay.testMode ? 'TEST merchant' : 'LIVE merchant (real payments)'} ${pay.merchantId} on ${new URL(pay.gatewayUrl).host} (API version ${pay.apiVersion}).`, notifications: Boolean(pay.notificationSecret) }
    : { enabled: false as const, live: false, text: `Not active. ${PAYMENT_DISABLED_TEXT[pay.reason]}${pay.detail ? ` ${pay.detail}` : ''}`, notifications: false };
}

// ---------------------------------------------------------------------------
// Notifications: things that need a person's attention, computed live from the database and
// shown only to roles that can act on them. Nothing is stored and nothing is sent.
// ---------------------------------------------------------------------------

export type Alert = { id: string; tone: 'warn' | 'info'; title: string; detail: string; href: string; count: number };

export async function getNotifications(role: AdminRole): Promise<Alert[]> {
  const allow = (p: Permission) => can(role, p);
  const threshold = config.lowStockThreshold;
  const dayAgo = new Date(Date.now() - 86400_000);
  const zero = Promise.resolve(0);
  const [toDispatch, staleUnpaid, failedPayments, outOfStock, lowStock, pendingReviews, noImages, draftPolicies] = await Promise.all([
    allow('orders:view') ? prisma.order.count({ where: { status: { in: ['PAID', 'PROCESSING'] } } }) : zero,
    allow('orders:view') ? prisma.order.count({ where: { status: 'PENDING', createdAt: { lt: dayAgo } } }) : zero,
    allow('payments:view') ? prisma.paymentTransaction.count({ where: { status: 'FAILED', createdAt: { gte: new Date(Date.now() - 7 * 86400_000) } } }) : zero,
    allow('inventory:manage') ? prisma.product.count({ where: { status: 'ACTIVE', stockQuantity: { lte: 0 } } }) : zero,
    allow('inventory:manage') ? prisma.product.count({ where: { status: 'ACTIVE', stockQuantity: { gt: 0, lte: threshold } } }) : zero,
    allow('reviews:moderate') ? prisma.review.count({ where: { status: 'PENDING' } }) : zero,
    allow('products:manage') ? prisma.product.count({ where: { status: 'ACTIVE', images: { none: {} } } }) : zero,
    allow('policies:manage') ? prisma.policy.count({ where: { publishedRevisionId: null } }) : zero,
  ]);
  const cjCounts = allow('supplierOrders:approve') ? await cjOrderCounts() : { awaiting: 0, failed: 0 };
  const alerts: Alert[] = [
    { id: 'cj-approval', tone: 'warn', title: 'Paid orders waiting for CJ approval', detail: 'Orders with CJdropshipping products. Nothing is sent to CJ until an admin approves.', href: '/cj#cj-orders', count: cjCounts.awaiting },
    { id: 'cj-failed', tone: 'warn', title: 'CJ supplier orders that failed', detail: 'Sending to CJdropshipping failed. Open the order to see the error and retry.', href: '/cj#cj-orders', count: cjCounts.failed },
    { id: 'dispatch', tone: 'warn', title: 'Orders waiting for dispatch', detail: 'Paid or processing orders that have not been shipped yet.', href: '/orders', count: toDispatch },
    { id: 'unpaid', tone: 'info', title: 'Unpaid orders older than 24 hours', detail: 'Customers placed these orders but no payment has been confirmed.', href: '/orders?status=PENDING', count: staleUnpaid },
    { id: 'failed-payments', tone: 'warn', title: 'Failed payment attempts (last 7 days)', detail: 'MPGS reported these attempts as failed or not captured.', href: '/payments?status=FAILED', count: failedPayments },
    { id: 'out-of-stock', tone: 'warn', title: 'Active products out of stock', detail: 'Customers cannot buy these until stock is added.', href: '/inventory', count: outOfStock },
    { id: 'low-stock', tone: 'info', title: `Active products at or below ${threshold} units`, detail: 'Low stock (threshold set by LOW_STOCK_THRESHOLD).', href: '/inventory', count: lowStock },
    { id: 'reviews', tone: 'info', title: 'Reviews waiting for moderation', detail: 'Reviews appear in the shop only after approval.', href: '/reviews?status=PENDING', count: pendingReviews },
    { id: 'no-images', tone: 'info', title: 'Active products without images', detail: 'Shown in the shop with a "photo coming soon" tile.', href: '/products', count: noImages },
    { id: 'policies', tone: 'info', title: 'Policies not yet published', detail: 'These policy pages are not visible in the shop.', href: '/policies', count: draftPolicies },
  ];
  return alerts.filter((a) => a.count > 0);
}

// ---------------------------------------------------------------------------
// System health: live checks of the database, migrations and storage (Super Admin only).
// ---------------------------------------------------------------------------

export type Check = { id: string; label: string; ok: boolean; detail: string };

export async function getSystemHealth() {
  const checks: Check[] = [];
  const t0 = performance.now();
  let dbOk = false;
  try {
    await prisma.$queryRaw`SELECT 1`;
    dbOk = true;
    checks.push({ id: 'database', label: 'Database connection', ok: true, detail: `Responded in ${Math.round(performance.now() - t0)} ms.` });
  } catch (e) {
    checks.push({ id: 'database', label: 'Database connection', ok: false, detail: e instanceof Error ? e.message.split('\n')[0] : 'Unavailable.' });
  }
  let migrations = { applied: 0, failed: 0, latest: null as string | null, latestAt: null as Date | null };
  if (dbOk) {
    try {
      const rows = await prisma.$queryRaw<{ migration_name: string; finished_at: Date | null; rolled_back_at: Date | null }[]>`
        SELECT migration_name, finished_at, rolled_back_at FROM "_prisma_migrations" ORDER BY started_at`;
      const done = rows.filter((r) => r.finished_at && !r.rolled_back_at);
      const failed = rows.filter((r) => !r.finished_at && !r.rolled_back_at);
      migrations = { applied: done.length, failed: failed.length, latest: done.at(-1)?.migration_name ?? null, latestAt: done.at(-1)?.finished_at ?? null };
      checks.push({ id: 'migrations', label: 'Database migrations', ok: failed.length === 0 && done.length > 0, detail: failed.length ? `${failed.length} migration(s) failed: ${failed.map((f) => f.migration_name).join(', ')}.` : `${done.length} applied. Latest: ${migrations.latest ?? '—'}.` });
    } catch {
      checks.push({ id: 'migrations', label: 'Database migrations', ok: false, detail: 'Migration history table not found. Run prisma migrate deploy.' });
    }
  }
  const s = dbOk ? await getSystemStatus() : null;
  if (s) {
    checks.push({ id: 'uploads', label: 'Image upload storage', ok: s.uploadWritable, detail: s.uploadWritable ? `${s.uploadDir} is writable.${s.uploadDirConfigured ? '' : ' UPLOAD_DIR is not set (development fallback).'}` : `Not writable: ${s.uploadError}` });
    checks.push({ id: 'images', label: 'Product image files', ok: s.catalogue.missingFileCount === 0, detail: s.catalogue.missingFileCount === 0 ? `All ${s.catalogue.checkedImages} recent image files found.` : `${s.catalogue.missingFileCount} of ${s.catalogue.checkedImages} image files are missing from the upload volume.` });
  }
  const gw = gatewayStatus();
  checks.push({ id: 'payments', label: gw.live ? 'MPGS payments (live)' : 'MPGS payments (test mode)', ok: gw.enabled, detail: gw.text });
  const mem = process.memoryUsage();
  return {
    checks,
    migrations,
    snapshot: s?.catalogue.snapshot ?? null,
    runtime: {
      node: process.version,
      env: process.env.NODE_ENV ?? 'development',
      uptimeSeconds: Math.round(process.uptime()),
      rssMb: Math.round(mem.rss / 1024 / 1024),
      heapMb: Math.round(mem.heapUsed / 1024 / 1024),
      checkedAt: new Date(),
    },
  };
}

// ---------------------------------------------------------------------------
// Emails: the platform has no email provider. This lists every customer and staff message the
// platform would send, what happens instead today, and how many such events occurred (real counts).
// ---------------------------------------------------------------------------

export async function getEmailOverview() {
  const since = new Date(Date.now() - 30 * 86400_000);
  const smtp = smtpPublicSummary(smtpStatus());
  const [grouped, recent] = await Promise.all([
    prisma.emailMessage.groupBy({ by: ['kind', 'status'], where: { createdAt: { gte: since } }, _count: { _all: true } }),
    prisma.emailMessage.findMany({ orderBy: { createdAt: 'desc' }, take: 50, select: { id: true, kind: true, toEmail: true, subject: true, status: true, attempts: true, lastError: true, sentAt: true, createdAt: true } }),
  ]);
  const count = (kind: string, status?: string) => grouped.filter((g) => g.kind === kind && (!status || g.status === status)).reduce((n, g) => n + g._count._all, 0);
  const messages = ([
    ['ORDER_CONFIRMATION', 'Order confirmation', 'Customer', 'After checkout. Guests get their private order link.'],
    ['PAYMENT_RECEIPT', 'Payment receipt', 'Customer', 'After MPGS verifies the payment. Test-mode payments are marked TEST: no money taken.'],
    ['SHIPPING_UPDATE', 'Shipped / delivered', 'Customer', 'When a parcel or order is marked Shipped or Delivered (by staff or the CJ tracking sync).'],
    ['PASSWORD_RESET', 'Password reset link', 'Customer', 'Self-service "Forgot password" or "Email link to customer" in the customer record.'],
    ['ADMIN_NOTIFICATION', 'Staff notifications', 'ADMIN_NOTIFICATION_EMAIL', 'New orders, payments (with a CJ approval reminder) and failed supplier orders.'],
  ] as const).map(([kind, name, audience, when]) => ({ kind, name, audience, when, total: count(kind), sent: count(kind, 'SENT'), failed: count(kind, 'FAILED') }));
  return { smtp, adminRecipients: adminRecipients(), messages, recent };
}

// ---------------------------------------------------------------------------
// API & integrations: every external connection and endpoint, with its real status.
// ---------------------------------------------------------------------------

export type Integration = { name: string; kind: string; status: 'active' | 'inactive' | 'manual' | 'not-configured'; detail: string; href?: string };

export async function getIntegrations(): Promise<Integration[]> {
  const gw = gatewayStatus();
  const [setting, auto, cj, cjCount, lastRun] = await Promise.all([getCurrencySetting(), getAutoStatus(), getCjSettings(), cjLinkedCount(), lastAutomationRun()]);
  const cjOn = cjConfigured();
  return [
    { name: 'Mastercard Payment Gateway Services (MPGS)', kind: 'Payments · Hosted Checkout', status: gw.enabled ? 'active' : 'not-configured', detail: `${gw.text} A TEST… merchant ID runs in test mode; any other merchant ID takes real payments.` },
    { name: 'MPGS webhook notifications', kind: 'Inbound webhook · /api/payments/mpgs/notification', status: gw.notifications ? 'active' : 'inactive', detail: gw.notifications ? 'On: requests must carry the shared secret header; each order is re-checked with MPGS before it is marked paid.' : 'Off (optional). Set MPGS_NOTIFICATION_SECRET on the Storefront to switch on.' },
    { name: 'Test-payment dispatch', kind: 'Safety switch', status: testDispatchAllowed() ? 'active' : 'inactive', detail: testDispatchAllowed() ? 'PAYMENTS_ALLOW_TEST_DISPATCH=true: test payments may be dispatched (staging only).' : 'Test-mode payments never unlock dispatch.' },
    { name: `Exchange rates: ${autoSourceLabel()}`, kind: 'Currency · outbound HTTPS', status: setting.autoEnabled ? 'active' : 'manual', detail: setting.autoEnabled ? `Automatic updates on.${auto.lastSuccessAt ? ` Last success ${new Date(auto.lastSuccessAt).toISOString().slice(0, 16).replace('T', ' ')} UTC.` : ''}${auto.lastError ? ` Last error: ${auto.lastError}` : ''}` : 'Automatic updates off: staff enter rates manually.', href: '/currency' },
    { name: 'Couriers and shipping rates', kind: 'Shipping', status: 'manual', detail: 'No courier API is connected. Zones, rates and tracking numbers are maintained by staff.', href: '/shipping' },
    { name: 'Suppliers', kind: 'Purchasing', status: 'manual', detail: 'Automatic supplier ordering is disabled until approved. Supplier records are kept for reference.', href: '/suppliers' },
    { name: 'CJdropshipping', kind: 'Supplier · API 2.0', status: cjOn ? 'active' : 'not-configured', detail: cjOn ? `Connected (CJ_API_KEY set). ${cjCount} product(s) imported; markup ${cj.markupPercent}%. Orders: ${cjOrderMode() === 'live' ? 'LIVE' : 'SANDBOX (simulated)'}, sent only after admin approval, shipped to ${cjShipTo()}; supplier payment ${cjOrderMode() === 'sandbox' ? 'simulated' : cjSupplierPaymentsEnabled() ? 'from CJ balance after approval' : 'manual in CJ'}.` : 'Not connected. Set CJ_API_KEY on the Admin Portal service to search and import CJ products and send approved orders.', href: '/cj' },
    { name: 'Cloudflare Turnstile (CAPTCHA)', kind: 'Security · Siteverify (server-side)', status: turnstileEnabled() ? 'active' : 'not-configured', detail: turnstileEnabled() ? `On (site key ${turnstileSiteKey()!.slice(0, 6)}…). Admin sign-in and the Storefront sign-in, registration, password reset, checkout, review and order-tracking forms are verified with Cloudflare on the server; failed or missing checks are refused.` : turnstileSwitchedOff() ? 'Switched off in API & Integrations: forms work without a challenge. The keys are kept; switch it on there to protect the forms again.' : 'Off. Set TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY on BOTH services (or in API & Integrations) to protect sign-in, registration, password reset, checkout, review and tracking forms.' },
    { name: 'Scheduled automation', kind: 'Coolify scheduled task · POST /admin/api/automation/run', status: automationConfigured() ? 'active' : 'not-configured', detail: automationConfigured() ? `On. Syncs CJ prices, stock, order status and tracking; never approves or sends supplier orders.${lastRun ? ` Last run ${lastRun.at.slice(0, 16).replace('T', ' ')} UTC: ${lastRun.ok ? 'OK' : 'with errors'} (${lastRun.steps.map((s) => `${s.name}: ${s.detail}`).join(' ')})` : ' No run recorded yet.'}` : 'Off. Set AUTOMATION_SECRET (32+ random characters) on the Admin service and add the Coolify scheduled task (see docs/COOLIFY.md).' },
    (() => {
      const smtp = smtpPublicSummary(smtpStatus());
      return { name: 'Email delivery (SMTP)', kind: 'Notifications · SMTP', status: smtp.enabled ? 'active' : 'not-configured', detail: smtp.enabled ? `On. Sends as ${smtp.from}${smtp.replyTo ? `, replies to ${smtp.replyTo}` : ''}, via ${smtp.host}:${smtp.port} (${smtp.security}). Order, receipt, password and shipping emails; failed sends are retried by the scheduled automation.` : `Off: ${smtp.reason}. Set the SMTP_* variables on BOTH services (see docs/COOLIFY.md).`, href: '/emails' } satisfies Integration;
    })(),
    { name: 'Storefront health endpoint', kind: 'GET /api/health (Storefront)', status: 'active', detail: 'Used by Coolify health checks and the shop connection check. Returns product counts and a one-way catalogue fingerprint only.', href: '/system-health' },
    { name: 'Admin API', kind: 'REST · /admin/api/*', status: 'active', detail: 'Session-cookie authentication, same-origin checks on every change, and role permissions enforced on the server. No public API keys are issued.' },
  ];
}
