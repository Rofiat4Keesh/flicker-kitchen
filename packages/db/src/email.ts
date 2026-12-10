/**
 * Transactional email for the Storefront and Admin Portal (shared, so neither app duplicates it).
 *
 * Every message is first written to the EmailMessage outbox (with a de-duplication key, so the same
 * notification is never queued twice), then sent over SMTP in the background. A failed send is kept
 * and retried by the scheduled automation (up to MAX_ATTEMPTS). Sending never blocks or undoes the
 * action that triggered it (an order, a payment, a parcel update).
 *
 * Sender identity: "Flicker Kitchen" <SMTP_FROM_EMAIL>, replies to SMTP_REPLY_TO.
 * Nothing here logs or returns SMTP credentials.
 */
import { runtimeEnv } from './credential-runtime';
import { createHash, randomBytes } from 'node:crypto';
import { prisma } from './index';
import { isEmailAddress, sendSmtp, smtpStatus, type OutgoingMessage } from './smtp';

export const MAX_ATTEMPTS = 5;
export type EmailKind = 'ORDER_CONFIRMATION' | 'PAYMENT_RECEIPT' | 'PASSWORD_RESET' | 'SHIPPING_UPDATE' | 'ADMIN_NOTIFICATION' | 'TEST';

export const siteUrl = () => (process.env.NEXT_PUBLIC_SITE_URL || process.env.STOREFRONT_URL || 'https://flickerkitchensyn.com').replace(/\/+$/, '');

/** Staff who receive admin notifications: ADMIN_NOTIFICATION_EMAIL (comma-separated, up to 5). */
export function adminRecipients(env: Record<string, string | undefined> = process.env): string[] {
  return (env.ADMIN_NOTIFICATION_EMAIL ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(isEmailAddress).slice(0, 5);
}

// ---------------------------------------------------------------------------
// Outbox and delivery
// ---------------------------------------------------------------------------

/** Removes anything that could be a credential from an error before it is stored. */
export function safeError(e: unknown): string {
  let m = e instanceof Error ? e.message : String(e);
  const env = runtimeEnv();
  const host = (env.SMTP_HOST ?? '').toLowerCase();
  const user = env.SMTP_USER?.trim();
  // The password is always hidden. The login name is hidden too, unless it is a generic word that is part of
  // the server name (Resend's login is literally "resend"), where hiding it would only garble the host name.
  const secrets = [env.SMTP_PASSWORD, user && !host.includes(user.toLowerCase()) ? user : undefined];
  for (const secret of secrets) if (secret && secret.length >= 3) m = m.split(secret).join('[hidden]');
  return m.slice(0, 500);
}

export async function queueEmail(input: { kind: EmailKind; to: string; message: Omit<OutgoingMessage, 'to'>; dedupeKey?: string | null; orderId?: string | null }): Promise<string | null> {
  const to = input.to.trim().toLowerCase();
  if (!isEmailAddress(to)) return null;
  const status = smtpStatus();
  try {
    const row = await prisma.emailMessage.create({
      data: {
        kind: input.kind, toEmail: to, subject: input.message.subject.slice(0, 300), textBody: input.message.text, htmlBody: input.message.html,
        dedupeKey: input.dedupeKey ?? null, orderId: input.orderId ?? null,
        status: status.enabled ? 'QUEUED' : 'SKIPPED', lastError: status.enabled ? null : `Not sent: ${status.reason}`,
      },
      select: { id: true },
    });
    return status.enabled ? row.id : null;
  } catch (e) {
    // Unique dedupeKey: this notification was already queued.
    if ((e as { code?: string }).code === 'P2002') return null;
    throw e;
  }
}

/** Sends one queued message. Safe to call concurrently: the row is claimed before sending. */
export async function deliverEmail(id: string): Promise<'SENT' | 'FAILED' | 'SKIPPED'> {
  const status = smtpStatus();
  if (!status.enabled) return 'SKIPPED';
  const claimed = await prisma.emailMessage.updateMany({
    where: { id, attempts: { lt: MAX_ATTEMPTS }, OR: [{ status: { in: ['QUEUED', 'FAILED'] } }, { status: 'SENDING', updatedAt: { lt: new Date(Date.now() - 10 * 60_000) } }] },
    data: { status: 'SENDING', attempts: { increment: 1 } },
  });
  if (claimed.count === 0) return 'SKIPPED';
  const m = await prisma.emailMessage.findUniqueOrThrow({ where: { id } });
  try {
    await sendSmtp(status.config, { to: m.toEmail, subject: m.subject, text: m.textBody, html: m.htmlBody });
    await prisma.emailMessage.update({ where: { id }, data: { status: 'SENT', sentAt: new Date(), lastError: null } });
    return 'SENT';
  } catch (e) {
    await prisma.emailMessage.update({ where: { id }, data: { status: 'FAILED', lastError: safeError(e) } });
    return 'FAILED';
  }
}

/** Queue + send in the background. Never throws: email problems must not break the caller. */
export function sendInBackground(p: Promise<string | null>) {
  p.then((id) => (id ? deliverEmail(id) : null)).catch((e) => console.error(`[email] ${safeError(e)}`));
}

/** Retries queued and failed messages (scheduled automation). */
export async function deliverPendingEmails(limit = 50) {
  if (!smtpStatus().enabled) return { sent: 0, failed: 0, skipped: true };
  const rows = await prisma.emailMessage.findMany({
    where: { attempts: { lt: MAX_ATTEMPTS }, OR: [{ status: 'QUEUED', createdAt: { lt: new Date(Date.now() - 60_000) } }, { status: 'FAILED' }, { status: 'SENDING', updatedAt: { lt: new Date(Date.now() - 10 * 60_000) } }] },
    orderBy: { createdAt: 'asc' }, take: limit, select: { id: true },
  });
  let sent = 0;
  let failed = 0;
  for (const r of rows) (await deliverEmail(r.id)) === 'SENT' ? sent++ : failed++;
  return { sent, failed, skipped: false };
}

// ---------------------------------------------------------------------------
// Branded layout
// ---------------------------------------------------------------------------

export const esc = (v: unknown) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const BRAND = { indigo: '#0F2D3A', orange: '#FF7A00', cream: '#FFF6ED', grey: '#E6E8EB', text: '#26323a' };

type Block = { html: string; text: string };

export function layout(opts: { preheader: string; heading: string; blocks: Block[]; cta?: { label: string; url: string }; footerNote?: string }): { html: string; text: string } {
  const site = siteUrl();
  const cta = opts.cta
    ? `<tr><td style="padding:8px 32px 24px"><a href="${esc(opts.cta.url)}" style="display:inline-block;background:${BRAND.orange};color:#ffffff;text-decoration:none;font-weight:700;padding:12px 24px;border-radius:999px">${esc(opts.cta.label)}</a></td></tr>`
    : '';
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(opts.heading)}</title></head>
<body style="margin:0;background:${BRAND.cream};font-family:Arial,Helvetica,sans-serif;color:${BRAND.text}">
<span style="display:none;max-height:0;overflow:hidden">${esc(opts.preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${BRAND.cream};padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:16px;overflow:hidden">
<tr><td style="background:${BRAND.indigo};padding:20px 32px"><a href="${esc(site)}"><img src="${esc(site)}/brand/flicker-icon.png" width="44" height="44" alt="Flicker Kitchen" style="display:block;border:0"></a></td></tr>
<tr><td style="padding:28px 32px 8px"><h1 style="margin:0;font-size:22px;color:${BRAND.indigo}">${esc(opts.heading)}</h1></td></tr>
${opts.blocks.map((b) => `<tr><td style="padding:8px 32px;font-size:15px;line-height:1.55">${b.html}</td></tr>`).join('\n')}
${cta}
<tr><td style="padding:20px 32px;background:${BRAND.grey};font-size:12px;line-height:1.5;color:#55606a">${opts.footerNote ? `${esc(opts.footerNote)}<br>` : ''}Flicker Kitchen Synergy Ltd · <a href="${esc(site)}" style="color:${BRAND.indigo}">${esc(site.replace(/^https?:\/\//, ''))}</a><br>Questions? Reply to this email.</td></tr>
</table></td></tr></table></body></html>`;
  const text = [opts.heading, '', ...opts.blocks.map((b) => b.text), ...(opts.cta ? ['', `${opts.cta.label}: ${opts.cta.url}`] : []), '', ...(opts.footerNote ? [opts.footerNote] : []), `Flicker Kitchen Synergy Ltd · ${site}`, 'Questions? Reply to this email.'].join('\n');
  return { html, text };
}

const p = (text: string): Block => ({ html: `<p style="margin:0">${esc(text)}</p>`, text });
const note = (text: string): Block => ({ html: `<p style="margin:0;padding:12px 14px;border-radius:10px;background:#FFE3C7;color:#7a3b00;font-weight:600">${esc(text)}</p>`, text: `NOTE: ${text}` });

const money = (amount: unknown, currency: string) => {
  try {
    return new Intl.NumberFormat('en-NG', { style: 'currency', currency }).format(Number(amount));
  } catch {
    return `${currency} ${Number(amount).toFixed(2)}`;
  }
};

// ---------------------------------------------------------------------------
// Order emails
// ---------------------------------------------------------------------------

async function loadOrder(orderId: string) {
  return prisma.order.findUnique({
    where: { id: orderId },
    include: { items: { select: { productName: true, quantity: true, lineTotal: true } }, customer: { select: { email: true, firstName: true, passwordHash: true } } },
  });
}
type LoadedOrder = NonNullable<Awaited<ReturnType<typeof loadOrder>>>;

const recipientOf = (o: LoadedOrder) => o.contactEmail ?? o.customer?.email ?? null;
const firstName = (o: LoadedOrder) => (o.contactName?.split(' ')[0] || o.customer?.firstName || '').trim();
const hello = (o: LoadedOrder) => p(firstName(o) ? `Hello ${firstName(o)},` : 'Hello,');

/** Signed-in customers open the order page; guests get the private link (confirmation only) or the tracking page. */
function orderLink(o: LoadedOrder, guestToken?: string | null) {
  const site = siteUrl();
  if (guestToken) return `${site}/order/${encodeURIComponent(o.orderNumber)}?t=${encodeURIComponent(guestToken)}`;
  if (o.customer?.passwordHash) return `${site}/order/${encodeURIComponent(o.orderNumber)}`;
  return `${site}/track?order=${encodeURIComponent(o.orderNumber)}`;
}

function itemsBlock(o: LoadedOrder): Block {
  const rows = o.items.map((i) => `<tr><td style="padding:6px 0;border-bottom:1px solid #eee">${esc(i.productName)} × ${i.quantity}</td><td align="right" style="padding:6px 0;border-bottom:1px solid #eee">${esc(money(i.lineTotal, o.currency))}</td></tr>`).join('');
  const ship = Number(o.shippingAmount) > 0 ? money(o.shippingAmount, o.currency) : 'To be confirmed';
  const html = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px">${rows}
<tr><td style="padding:6px 0">Delivery</td><td align="right" style="padding:6px 0">${esc(ship)}</td></tr>
<tr><td style="padding:6px 0;font-weight:700;color:${BRAND.indigo}">Total</td><td align="right" style="padding:6px 0;font-weight:700;color:${BRAND.indigo}">${esc(money(o.total, o.currency))}</td></tr></table>`;
  const text = [...o.items.map((i) => `- ${i.productName} × ${i.quantity}: ${money(i.lineTotal, o.currency)}`), `Delivery: ${ship}`, `Total: ${money(o.total, o.currency)}`].join('\n');
  return { html, text };
}

function addressBlock(o: LoadedOrder): Block {
  const a = (o.shippingAddress ?? {}) as Record<string, string | null | undefined>;
  const lines = [a.fullName, a.line1, a.line2, [a.city, a.state].filter(Boolean).join(', '), a.postalCode, a.country].filter((x): x is string => !!x);
  return { html: `<p style="margin:0"><strong>Delivering to</strong><br>${lines.map(esc).join('<br>')}</p>`, text: `Delivering to:\n${lines.join('\n')}` };
}

/** Order confirmation (Storefront, right after checkout). */
export function notifyOrderPlaced(orderId: string, guestToken: string | null) {
  sendInBackground((async () => {
    const o = await loadOrder(orderId);
    const to = o && recipientOf(o);
    if (!o || !to) return null;
    const m = layout({
      preheader: `We have received order ${o.orderNumber}.`,
      heading: `Thank you for your order ${o.orderNumber}`,
      blocks: [hello(o), p('We have received your order. Here is a summary.'), itemsBlock(o), addressBlock(o),
        p(o.paymentStatus === 'SUCCESSFUL' ? 'Your payment has been received.' : 'Your order is waiting for payment. You can pay from your order page; we will email a receipt once payment is confirmed.')],
      cta: { label: 'View your order', url: orderLink(o, guestToken) },
      footerNote: guestToken ? 'Keep this email: the button is your private link to this order.' : undefined,
    });
    return queueEmail({ kind: 'ORDER_CONFIRMATION', to, orderId, dedupeKey: `order-confirmation:${orderId}`, message: { subject: `Order ${o.orderNumber} received – Flicker Kitchen`, ...m } });
  })());
}

/** Payment receipt (Storefront, after MPGS verifies the payment). Test-mode payments are clearly marked. */
export function notifyPaymentReceived(orderId: string) {
  sendInBackground((async () => {
    const o = await loadOrder(orderId);
    const to = o && recipientOf(o);
    if (!o || !to || o.paymentStatus !== 'SUCCESSFUL') return null;
    const m = layout({
      preheader: `Payment received for order ${o.orderNumber}.`,
      heading: `Payment receipt for order ${o.orderNumber}`,
      blocks: [
        ...(o.paymentTestMode ? [note('TEST PAYMENT: this was a test-mode transaction. No money was taken and this is not a tax receipt.')] : []),
        hello(o), p(`We have received payment of ${money(o.total, o.currency)} for order ${o.orderNumber}.`),
        p(`Payment reference: ${o.paymentReference ?? '—'}${o.paidAt ? ` · ${o.paidAt.toUTCString()}` : ''}`), itemsBlock(o),
        p('We will email you again when your order is on its way.'),
      ],
      cta: { label: 'View your order', url: orderLink(o) },
    });
    return queueEmail({ kind: 'PAYMENT_RECEIPT', to, orderId, dedupeKey: `receipt:${orderId}`, message: { subject: `${o.paymentTestMode ? '[TEST] ' : ''}Payment receipt for order ${o.orderNumber} – Flicker Kitchen`, ...m } });
  })());
}

/** Parcel shipped / delivered (Admin Portal, by staff or the CJ tracking sync). */
export function notifyShipment(orderId: string, shipmentId: string, status: 'SHIPPED' | 'DELIVERED') {
  sendInBackground((async () => {
    const o = await loadOrder(orderId);
    const to = o && recipientOf(o);
    const sh = await prisma.shipment.findUnique({ where: { id: shipmentId }, include: { courier: { select: { name: true } }, items: { include: { orderItem: { select: { productName: true } } } } } });
    if (!o || !to || !sh) return null;
    const carrier = sh.courier?.name ?? sh.carrierName;
    const what = sh.items.map((i) => `${i.orderItem.productName} × ${i.quantity}`).join(', ');
    const shipped = status === 'SHIPPED';
    const tracking: Block[] = sh.trackingNumber ? [{
      html: `<p style="margin:0"><strong>Tracking number:</strong> ${sh.trackingUrl ? `<a href="${esc(sh.trackingUrl)}" style="color:${BRAND.indigo}">${esc(sh.trackingNumber)}</a>` : esc(sh.trackingNumber)}${carrier ? ` (${esc(carrier)})` : ''}</p>`,
      text: `Tracking number: ${sh.trackingNumber}${carrier ? ` (${carrier})` : ''}${sh.trackingUrl ? ` ${sh.trackingUrl}` : ''}`,
    }] : carrier ? [p(`Courier: ${carrier}`)] : [];
    const m = layout({
      preheader: shipped ? `Your order ${o.orderNumber} is on its way.` : `Your order ${o.orderNumber} has been delivered.`,
      heading: shipped ? `Your order ${o.orderNumber} is on its way` : `Your order ${o.orderNumber} has been delivered`,
      blocks: [hello(o), p(shipped ? `Parcel ${sh.sequence} has been dispatched: ${what}.` : `Parcel ${sh.sequence} has been delivered: ${what}.`), ...tracking, ...(shipped ? [addressBlock(o)] : [p('We hope you enjoy it. Reply to this email if anything is not right.')])],
      cta: { label: shipped ? 'Track your order' : 'View your order', url: orderLink(o) },
    });
    return queueEmail({ kind: 'SHIPPING_UPDATE', to, orderId, dedupeKey: `shipment:${shipmentId}:${status}`, message: { subject: `${shipped ? 'Shipped' : 'Delivered'}: order ${o.orderNumber} – Flicker Kitchen`, ...m } });
  })());
}

/** Order moved to Shipped / Delivered by staff without parcels. */
export function notifyOrderStatus(orderId: string, status: 'SHIPPED' | 'DELIVERED') {
  sendInBackground((async () => {
    const o = await loadOrder(orderId);
    const to = o && recipientOf(o);
    if (!o || !to) return null;
    const shipped = status === 'SHIPPED';
    const m = layout({
      preheader: shipped ? `Your order ${o.orderNumber} is on its way.` : `Your order ${o.orderNumber} has been delivered.`,
      heading: shipped ? `Your order ${o.orderNumber} is on its way` : `Your order ${o.orderNumber} has been delivered`,
      blocks: [hello(o), p(shipped ? 'Your order has been dispatched.' : 'Your order has been delivered.'), ...(shipped && (o.carrier || o.trackingNumber) ? [p(`Delivery: ${[o.carrier, o.trackingNumber && `tracking ${o.trackingNumber}`].filter(Boolean).join(', ')}`)] : [])],
      cta: { label: 'View your order', url: orderLink(o) },
    });
    return queueEmail({ kind: 'SHIPPING_UPDATE', to, orderId, dedupeKey: `order-status:${orderId}:${status}`, message: { subject: `${shipped ? 'Shipped' : 'Delivered'}: order ${o.orderNumber} – Flicker Kitchen`, ...m } });
  })());
}

// ---------------------------------------------------------------------------
// Password reset
// ---------------------------------------------------------------------------

const sha256 = (v: string) => createHash('sha256').update(v).digest('hex');

/** One-time link valid 24 hours; older unused links are invalidated. Only the hash is stored. */
export async function createCustomerResetToken(customerId: string, createdByAdminId: string | null) {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + 24 * 3600 * 1000);
  await prisma.$transaction([
    prisma.customerPasswordReset.updateMany({ where: { customerId, usedAt: null }, data: { usedAt: new Date() } }),
    prisma.customerPasswordReset.create({ data: { customerId, tokenHash: sha256(token), expiresAt, createdByAdminId } }),
  ]);
  return { token, path: `/account/reset?token=${token}`, expiresAt };
}

/** Emails a reset link. Returns false (and creates nothing) when email is off or the account cannot sign in. */
export async function emailCustomerResetLink(customerId: string, createdByAdminId: string | null): Promise<boolean> {
  if (!smtpStatus().enabled) return false;
  const c = await prisma.customer.findUnique({ where: { id: customerId }, select: { id: true, email: true, firstName: true, isActive: true, passwordHash: true } });
  if (!c || !c.isActive || !c.passwordHash) return false;
  const { path, expiresAt } = await createCustomerResetToken(c.id, createdByAdminId);
  const m = layout({
    preheader: 'Choose a new password for your Flicker Kitchen account.',
    heading: 'Reset your password',
    blocks: [p(c.firstName ? `Hello ${c.firstName},` : 'Hello,'), p('We received a request to reset the password for your Flicker Kitchen account. The link works once and expires in 24 hours.'), p('If you did not ask for this, ignore this email: your password stays the same.')],
    cta: { label: 'Choose a new password', url: `${siteUrl()}${path}` },
    footerNote: `Link expires ${expiresAt.toUTCString()}. We will never ask for your password.`,
  });
  const id = await queueEmail({ kind: 'PASSWORD_RESET', to: c.email, message: { subject: 'Reset your Flicker Kitchen password', ...m } });
  if (id) sendInBackground(Promise.resolve(id));
  return Boolean(id);
}

// ---------------------------------------------------------------------------
// Staff notifications and test message
// ---------------------------------------------------------------------------

export function notifyAdmins(input: { subject: string; lines: string[]; adminPath: string; dedupeKey: string; orderId?: string | null }) {
  for (const to of adminRecipients()) {
    sendInBackground((async () => {
      const m = layout({ preheader: input.subject, heading: input.subject, blocks: input.lines.map(p), cta: { label: 'Open in the Admin Portal', url: `${siteUrl()}/admin${input.adminPath}` }, footerNote: 'Staff notification from the Flicker Kitchen Admin Portal.' });
      return queueEmail({ kind: 'ADMIN_NOTIFICATION', to, orderId: input.orderId, dedupeKey: `${input.dedupeKey}:${to}`, message: { subject: `[Flicker Admin] ${input.subject}`, ...m } });
    })());
  }
}

/** Sends a test message immediately and reports the result (Admin → Emails). */
export async function sendTestEmail(to: string): Promise<{ ok: boolean; error?: string }> {
  const status = smtpStatus();
  if (!status.enabled) return { ok: false, error: status.reason };
  const m = layout({ preheader: 'SMTP test from Flicker Kitchen.', heading: 'Email delivery is working', blocks: [p('This is a test message from the Flicker Kitchen Admin Portal. If you can read it, order, receipt, password and shipping emails can be delivered.')] });
  const id = await queueEmail({ kind: 'TEST', to, message: { subject: 'Flicker Kitchen email test', ...m } });
  if (!id) return { ok: false, error: 'Not a valid email address.' };
  const result = await deliverEmail(id);
  if (result === 'SENT') return { ok: true };
  const row = await prisma.emailMessage.findUnique({ where: { id }, select: { lastError: true } });
  return { ok: false, error: row?.lastError ?? 'Not sent.' };
}
