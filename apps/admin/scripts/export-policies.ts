/**
 * Writes docs/legal-review/POLICIES_FOR_LEGAL_REVIEW.md: every policy text exactly as the Admin Portal
 * publishes it, the operational decisions taken for publication, and the remaining legal questions.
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

const drafts = [...POLICY_DRAFTS].sort((a, b) => a.sortOrder - b.sortOrder);

const lines: string[] = [];
lines.push(`# FLICKER KITCHEN SYNERGY LTD. — customer policies for legal review`, '');
lines.push(`_Text set ${POLICY_DRAFT_SET}. Generated from the code; do not edit by hand. These texts are published in the shop on management's instruction; publication is not a legal review._`, '');
lines.push('## Purpose of this pack', '');
lines.push('These are the 12 customer-facing policies of the FLICKER online shop, exactly as published. Management instructed publication in December 2026 so that customers have complete terms; FLICKER still asks a qualified Nigerian lawyer to review them. Changes are made in the Admin Portal (Policies), where every version is kept.', '');
lines.push('### How the business currently works (facts the texts rely on)', '');
for (const f of [
  'Delivery to all 36 states and the FCT through seven approved zones (Lagos ₦4,000; Ogun ₦5,000; Southwest ₦7,500; Abuja/FCT ₦10,000; South-South & Southeast ₦12,500; North Central ₦12,500; Northwest & Northeast ₦15,000) with approved estimates from 1–3 to 5–10 business days.',
  'Delivery fee = zone base fee × weight multiplier (1× up to 2 kg, 1.5× up to 5 kg, 2× up to 10 kg, 3× up to 20 kg); above 20 kg quoted manually. Chargeable weight is the greater of actual and volumetric weight (L × W × H ÷ 5,000). Express delivery is not offered.',
  'International delivery to any listed country at a provisional rate (management instruction, December 2026): ₦42,000 for the first 2 kg plus ₦21,000 per additional kg, estimate 10–20 business days. It is derived from published cross-border references (Jumia Global US$15/kg; Jumia Global and Temu delivery times; Jiji publishes no international shipping) at ₦1,400/US$, and is not a verified courier rate. Staff can set verified per-country rates, which take priority. Customs duties are payable by the recipient.',
  'Orders may ship in several parcels (for example from different suppliers); the delivery fee is charged once per order.',
  'No live online payment yet (an MPGS card gateway is built in test mode only, with no credentials): nothing is charged when an order is placed. Orders are saved as "Pending payment"; staff contact the customer to confirm availability, any delivery fee not shown, and how to pay.',
  'Prices are set and charged in Nigerian Naira. Prices can be displayed as estimates in USD, GBP or EUR, using a rate entered by staff or (if management switches it on) fetched from a published rate provider; a staff-entered rate takes priority.',
  'Some products are sent out by suppliers on FLICKER\'s behalf; FLICKER remains the seller.',
  'Customer accounts, wishlists and moderated reviews (verified purchasers only). Cookie consent banner; no analytics or marketing cookies in use. No marketing messages, order emails or SMS are sent.',
]) lines.push(`- ${f}`);
lines.push('', '### Operational decisions taken for publication (please confirm)', '');
for (const q of [
  'Terms: customers under 18 must order through a parent or guardian; disputes go to the courts of Nigeria; no limitation of liability beyond foreseeable loss.',
  'Returns: items that are not faulty may be returned within 7 days of delivery if unused and in original packaging (reflecting FCCPA s.122, as online buyers cannot examine goods first); the customer pays return delivery unless the law requires otherwise; the original delivery fee is refunded only for damaged, faulty or wrong items.',
  'Damaged or faulty items: no fixed reporting deadline is stated ("as soon as you notice"), so statutory rights are not shortened.',
  'Cancellation: no cancellation charge before shipping; unpaid orders may be cancelled after trying to contact the customer (no fixed hold period).',
  'Refunds, complaint handling and inspection: no fixed number of days is promised; customers are told when a refund is approved and sent.',
  'Privacy: no fixed retention periods (tied to purpose and tax/accounting rules); breach notification to the NDPC within 72 hours as NDPA s.40 requires; transfers abroad only as the NDPA permits.',
  'Billing: no VAT statement is made, because the VAT treatment has not been confirmed.',
  'Warranty: FLICKER covers transport for items faulty on delivery; manufacturer warranty exclusions are described in general terms.',
]) lines.push(`- ${q}`);
lines.push('', '### Remaining legal risks and questions for the reviewing lawyer', '');
for (const q of [
  'Company identification: the RC number and registered office address are not stated anywhere (only "Kubwa, Abuja"). Confirm what must appear under CAMA 2020 and consumer law, and supply the details.',
  'Are the texts consistent with the Federal Competition and Consumer Protection Act 2018 and FCCPC guidance, in particular the 7-day return window, return delivery cost, refunds, warranty, "was" price and liability wording?',
  'Is the Privacy Policy sufficient under the Nigeria Data Protection Act 2023 and the NDPC General Application and Implementation Directive (lawful bases, retention, international transfers, any DPO appointment or registration as a controller of major importance)?',
  'Is the contract-formation wording (order = offer; contract on confirmation and payment) appropriate, and is the choice of Nigerian courts sufficient?',
  'International delivery: customs, export and import wording, and whether any destination should be excluded.',
  'VAT: whether prices must be stated as VAT-inclusive and how VAT is shown on orders and receipts.',
  'Whether the escalation routes in the Complaints policy (FCCPC, NDPC) are correctly described, and whether any mediation or ADR should be offered.',
]) lines.push(`1. ${q}`);
lines.push('', '## Full texts', '');
lines.push('Each policy appears at `/policies/<slug>`. Links between policies use those addresses.', '');
for (const d of drafts) {
  lines.push('---', '', `## ${d.title}`, '', `_Address: /policies/${d.slug} · Status: published (system text set ${POLICY_DRAFT_SET})_`, '');
  // Policy headings shift down one level inside this pack.
  lines.push(d.body.replace(/^(#{2,5}) /gm, '#$1 '), '');
}
const text = `${lines.join('\n').trim()}\n`;
const open = drafts.filter((d) => d.body.includes(TO_CONFIRM_MARKER)).map((d) => d.slug);
if (open.length) throw new Error(`Policies still contain [TO CONFIRM] items: ${open.join(', ')}.`);

if (process.argv.includes('--check')) {
  const current = existsSync(out) ? readFileSync(out, 'utf8') : '';
  if (current !== text) { console.error('docs/legal-review/POLICIES_FOR_LEGAL_REVIEW.md is out of date. Run npm run policies:export -w flicker-kitchen-admin'); process.exit(1); }
  console.log('Legal review pack is up to date.');
} else {
  mkdirSync(path.dirname(out), { recursive: true });
  writeFileSync(out, text);
  console.log(`Wrote ${path.relative(root, out)} (${drafts.length} policies).`);
}
