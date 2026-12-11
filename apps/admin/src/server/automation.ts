/**
 * Scheduled automation (run by a Coolify scheduled task calling POST /admin/api/automation/run with
 * `Authorization: Bearer $AUTOMATION_SECRET`). It only READS from suppliers and updates the shop:
 *  - CJ product prices and stock (one batch per run),
 *  - CJ supplier-order status and tracking (customers see shipped/delivered/tracking on their order page),
 *  - new kitchen utensils from the chosen CJ categories, added to Kitchen utensils review (never published by automation).
 * It never approves, rejects, submits or pays a supplier order: those stay admin-only actions.
 */
import { createHash, timingSafeEqual } from 'node:crypto';
import { deliverPendingEmails } from '@flicker/db/email';
import { autoApproveCjOrders } from './cj-orders';
import { prisma } from '@flicker/db';
import { cjConfigured, cjLinkedCount, syncCjProducts } from './cj';
import { syncCjOrders } from './cj-orders';
import { getKitchenSelection, refreshKitchenCandidates } from './cj-kitchen';

export const AUTOMATION_KEY = 'automation.lastRun';
const ACTOR = { id: null, name: 'Automation (scheduled)' };

export function automationConfigured() {
  return (process.env.AUTOMATION_SECRET?.trim().length ?? 0) >= 32;
}

/** Constant-time check of the bearer token. Off (always false) unless AUTOMATION_SECRET has 32+ characters. */
export function automationAuthorised(header: string | null): boolean {
  const secret = process.env.AUTOMATION_SECRET?.trim();
  if (!secret || secret.length < 32 || !header?.startsWith('Bearer ')) return false;
  const h = (v: string) => createHash('sha256').update(v).digest();
  return timingSafeEqual(h(header.slice(7).trim()), h(secret));
}

type Step = { name: string; ok: boolean; detail: string };

export async function runAutomation() {
  const steps: Step[] = [];
  if (!cjConfigured()) {
    steps.push({ name: 'CJdropshipping', ok: true, detail: 'Skipped: CJ_API_KEY is not set.' });
  } else {
    try {
      if ((await cjLinkedCount()) === 0) steps.push({ name: 'CJ prices and stock', ok: true, detail: 'No CJ products imported yet.' });
      else {
        const r = await syncCjProducts(ACTOR);
        steps.push({ name: 'CJ prices and stock', ok: r.failed.length === 0, detail: `Checked ${r.checked}: ${r.priceChanged} price and ${r.stockChanged} stock change(s)${r.failed.length ? `; ${r.failed.length} failed (${r.failed.slice(0, 3).map((f) => f.name).join(', ')})` : ''}${r.remaining ? `; ${r.remaining} left for later runs` : ''}.` });
      }
    } catch (e) {
      steps.push({ name: 'CJ prices and stock', ok: false, detail: e instanceof Error ? e.message : 'failed' });
    }
    try {
      const sel = await getKitchenSelection();
      if (!sel.categories.length) steps.push({ name: 'CJ kitchen utensils', ok: true, detail: `Skipped: no kitchen-utensil categories chosen${sel.error ? ` (${sel.error})` : ''}.` });
      else {
        const r = await refreshKitchenCandidates(ACTOR, { pagesPerCategory: 1 });
        steps.push({ name: 'CJ kitchen utensils', ok: r.failed.length === 0, detail: `${r.added} new product(s) waiting for review, ${r.updated} refreshed; nothing published${r.failed.length ? `; ${r.failed.length} categor${r.failed.length === 1 ? 'y' : 'ies'} failed` : ''}.` });
      }
    } catch (e) {
      steps.push({ name: 'CJ kitchen utensils', ok: false, detail: e instanceof Error ? e.message : 'failed' });
    }
    try {
      const r = await autoApproveCjOrders();
      steps.push({ name: 'Automatic supplier ordering', ok: true, detail: !r.enabled ? 'Off: paid orders wait for an admin.' : `${r.sent} paid order(s) sent to CJ${r.skipped.length ? `; ${r.skipped.length} left for staff (${r.skipped.slice(0, 3).map((x) => `${x.orderNumber}: ${x.reason}`).join('; ')})` : ''}.` });
    } catch (e) {
      steps.push({ name: 'Automatic supplier ordering', ok: false, detail: e instanceof Error ? e.message : 'failed' });
    }
    try {
      const r = await syncCjOrders(ACTOR);
      steps.push({ name: 'CJ order status and tracking', ok: r.failed.length === 0, detail: `Checked ${r.checked} open CJ order(s); ${r.changed} updated${r.failed.length ? `; ${r.failed.length} failed` : ''}.` });
    } catch (e) {
      steps.push({ name: 'CJ order status and tracking', ok: false, detail: e instanceof Error ? e.message : 'failed' });
    }
  }
  try {
    const r = await deliverPendingEmails();
    steps.push({ name: 'Email retries', ok: r.failed === 0, detail: r.skipped ? 'Skipped: SMTP is not configured.' : `${r.sent} sent, ${r.failed} still failing.` });
  } catch (e) {
    steps.push({ name: 'Email retries', ok: false, detail: e instanceof Error ? e.message.slice(0, 200) : 'failed' });
  }
  const result = { at: new Date().toISOString(), ok: steps.every((s) => s.ok), steps };
  await prisma.storeSetting.upsert({ where: { key: AUTOMATION_KEY }, create: { key: AUTOMATION_KEY, value: result, updatedByName: ACTOR.name }, update: { value: result, updatedByName: ACTOR.name } });
  return result;
}

export async function lastAutomationRun(): Promise<{ at: string; ok: boolean; steps: Step[] } | null> {
  const row = await prisma.storeSetting.findUnique({ where: { key: AUTOMATION_KEY } });
  return (row?.value as { at: string; ok: boolean; steps: Step[] } | undefined) ?? null;
}
