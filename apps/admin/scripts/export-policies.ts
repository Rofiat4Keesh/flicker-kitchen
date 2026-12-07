/**
 * Writes docs/legal-review/POLICIES_FOR_LEGAL_REVIEW.md: every draft policy text (exactly as the
 * Admin Portal creates it), the open business decisions and the questions for the reviewing lawyer.
 *
 *   npm run policies:export -w flicker-kitchen-admin
 *
 * Generated from apps/admin/src/server/policy-drafts.ts, so the pack always matches the code.
 * Use --check to fail (exit 1) when the committed pack is out of date.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { POLICY_DRAFTS, POLICY_DRAFT_SET, TO_CONFIRM_MARKER } from '../src/server/policy-drafts';

const root = path.resolve(__dirname, '../../..');
const out = path.join(root, 'docs/legal-review/POLICIES_FOR_LEGAL_REVIEW.md');

const items = (body: string) => [...body.matchAll(/\[TO CONFIRM:?\s*([^\]]*)\]/g)].map((m) => m[1].trim()).filter(Boolean);
const drafts = [...POLICY_DRAFTS].sort((a, b) => a.sortOrder - b.sortOrder);

const lines: string[] = [];
lines.push(`# FLICKER KITCHEN SYNERGY LTD. — customer policies for legal review`, '');
lines.push(`_Draft set ${POLICY_DRAFT_SET}. Generated from the code; do not edit by hand. None of these texts is published in the shop._`, '');
lines.push('## Purpose of this pack', '');
lines.push('These are the 12 customer-facing policies prepared for the FLICKER online shop. They are **drafts**. Before any is published, FLICKER asks a qualified Nigerian lawyer to review them and management to decide the items marked `[TO CONFIRM: …]`. The shop software will not let a text containing such a marker be approved or published.', '');
lines.push('### How the business currently works (facts the texts rely on)', '');
for (const f of [
  'Online orders from customers in Nigeria only; no international delivery.',
  'No online payment yet: nothing is charged when an order is placed. Orders are saved as "Pending payment"; staff contact the customer to confirm availability, any delivery fee not shown, and how to pay.',
  'Prices are set and charged in Nigerian Naira. Prices can be displayed as estimates in USD, GBP or EUR, using a rate entered by staff or (if management switches it on) fetched from a published rate provider; a staff-entered rate takes priority.',
  'Delivery fees are calculated from the delivery zone (state) and the parcel\'s chargeable weight (greater of actual and volumetric weight) where staff have entered fees; otherwise the fee is confirmed by staff before payment. Delivery estimates are shown only where staff have approved one, and are stated as not guaranteed.',
  'Some products are sent out by suppliers on FLICKER\'s behalf; FLICKER remains the seller.',
  'Customer accounts, wishlists and moderated reviews (verified purchasers only). Cookie consent banner; no analytics or marketing cookies in use.',
]) lines.push(`- ${f}`);
lines.push('', '### Questions for the reviewing lawyer', '');
for (const q of [
  'Are the texts consistent with the Federal Competition and Consumer Protection Act 2018 and FCCPC guidance, in particular the returns, refunds, warranty, "was" price and liability wording?',
  'Is the Privacy Policy sufficient under the Nigeria Data Protection Act 2023 (lawful bases, data subject rights, retention, international transfers, breach notification, any DPO / registration duty)?',
  'Is the contract-formation wording (order = offer; contract on confirmation and payment) appropriate, and which courts should have jurisdiction?',
  'What limitation of liability, if any, may lawfully be added to the Terms?',
  'Minimum age for placing orders, and any statements needed about children\'s data.',
  'Whether the escalation routes in the Complaints policy (FCCPC, NDPC) are correctly described, and whether any mediation or ADR should be offered.',
  'Any mandatory company information (RC number, registered office) or VAT statements that must appear.',
]) lines.push(`1. ${q}`);
lines.push('', '## Open business decisions (by policy)', '');
for (const d of drafts) {
  const list = [...new Set(items(d.body))];
  lines.push(`### ${d.title}`, '');
  for (const i of list) lines.push(`- [ ] ${i}`);
  lines.push('');
}
lines.push('## Full texts', '');
lines.push('Each policy appears at `/policies/<slug>` once published. Links between policies use those addresses.', '');
for (const d of drafts) {
  lines.push('---', '', `## ${d.title}`, '', `_Address: /policies/${d.slug} · Status: draft · Contains ${items(d.body).length} item(s) to confirm_`, '');
  // Policy headings shift down one level inside this pack.
  lines.push(d.body.replace(/^(#{2,5}) /gm, '#$1 '), '');
}
const text = `${lines.join('\n').trim()}\n`;
if (!text.includes(TO_CONFIRM_MARKER)) throw new Error('No [TO CONFIRM] items found: check the drafts.');

if (process.argv.includes('--check')) {
  const current = existsSync(out) ? readFileSync(out, 'utf8') : '';
  if (current !== text) { console.error('docs/legal-review/POLICIES_FOR_LEGAL_REVIEW.md is out of date. Run npm run policies:export -w flicker-kitchen-admin'); process.exit(1); }
  console.log('Legal review pack is up to date.');
} else {
  mkdirSync(path.dirname(out), { recursive: true });
  writeFileSync(out, text);
  console.log(`Wrote ${path.relative(root, out)} (${drafts.length} policies).`);
}
