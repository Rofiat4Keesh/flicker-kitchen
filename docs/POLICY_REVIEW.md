# Policy review: assumptions and decisions required

_Status (8 December 2026): **all 12 policies are published** (system text set 3) on management
instruction. Every `[TO CONFIRM]` item was resolved with a conservative wording that invents no
facts (see "Operational decisions taken for publication" in the legal review pack). **Publication is
not a legal review**: the texts still need review by a Nigerian lawyer. The sections below describing
draft set 2 and its open decisions are kept as history._

## Legal review pack
`docs/legal-review/POLICIES_FOR_LEGAL_REVIEW.md` holds all 12 draft texts, the facts they rely on,
the questions for the reviewing lawyer and a checklist of every open decision. It is generated from
the code (`npm run policies:export -w flicker-kitchen-admin`) and a unit test fails if it is out of
date. Send it to the lawyer; enter the agreed wording in `/admin/policies`, then approve and publish.

## How the workflow protects customers
- Every policy starts as a **draft**. Drafts are visible only in the Admin Portal; the shop shows a
  "being prepared" notice until a version is published.
- Any text marked **`[TO CONFIRM: …]`** is an unconfirmed business decision. A version that still
  contains one **cannot be approved**, so it can never be published by mistake.
- Approval locks a version. Later changes need a new draft; every version is kept with author,
  approver, dates, change note and effective date. Publishing, unpublishing and edits are written to
  the audit log (`/admin/audit`).
- Policy text is stored as plain text with a small formatting syntax and rendered without HTML, so
  no script or markup can be injected into the shop.

## Drafting approach (draft set 2, December 2026)
- **12 policies:** Terms and Conditions, Privacy, Cookie, Billing and Payment, Shipping and Delivery,
  Order Processing, Returns and Refunds, Order Cancellation, Warranty and Product Care, Customer
  Complaints and Dispute Resolution, Acceptable Use, and FAQ. Texts live in
  `apps/admin/src/server/policy-drafts.ts`.
- **References, not copies.** The structure follows what Nigerian shoppers know from large local
  marketplaces such as Jumia and Jiji: return rules by situation (damaged/wrong vs change of mind),
  a separate warranty and product-care policy, order statuses and tracking, account and review rules,
  and "stay safe" advice (never pay into a personal account, staff never ask for passwords or PINs).
  **No text was copied.** Every sentence is written for FLICKER, and no marketplace-specific promise
  (fixed return windows, fixed refund days, free-delivery thresholds) was adopted.
- The texts describe how FLICKER works **now**: zone- and weight-based delivery fees shown at checkout
  when a rate exists (otherwise confirmed before payment, with free cancellation); delivery estimates
  only where staff have approved one for the zone, stated as not guaranteed; NGN prices with
  approximate USD/GBP/EUR display (manual rates take priority over automatic ones); no online payment,
  orders saved as *Pending payment*; delivery within Nigeria only.
- **Not invented:** delivery prices or times, refund timelines, warranty promises, payment methods,
  bank details, retention periods, liability limits or legal obligations. Each is a `[TO CONFIRM]` item.
- **Legal references** are limited to the Nigeria Data Protection Act 2023 (and the Nigeria Data
  Protection Commission) and the Federal Competition and Consumer Protection Act 2018 (and the
  FCCPC), stated in general terms. **A qualified Nigerian lawyer should review all texts before
  publication**, in particular the Terms (liability, jurisdiction, minimum age), the Privacy Policy
  (lawful bases, rights, international transfers, retention, breach notification) and the complaints
  escalation routes. This review is a management action; it has not been done.
- **Updating existing installations.** On start, the Admin Portal creates missing policies and
  refreshes a policy to the latest draft text **only** while it is the untouched system draft
  (single version 1, still a draft, never edited by staff, never published). Anything staff have
  edited, approved or published is never changed.

## Conservative assumptions used in the drafts (please confirm or change)
| Assumption | Where |
| --- | --- |
| An order is an offer; the contract is formed when FLICKER confirms acceptance and payment is arranged | Terms, Order Processing |
| FLICKER is the seller and single point of contact, even when a supplier sends the parcel | Terms, Order Processing |
| A paid order that FLICKER declines or cancels is refunded | Terms, Cancellation |
| Customers may cancel free of charge before paying, and before dispatch after paying (if it can still be stopped) | Cancellation |
| Customers may cancel free of charge if they do not accept a delivery fee confirmed by staff | Shipping, Billing, Cancellation |
| Chargeable weight = greater of actual and volumetric weight; fee = zone base fee + per-kg charge above the included weight | Shipping |
| Delivery estimates start once the order is confirmed and paid, and are not guarantees | Shipping, FAQ |
| Products are never substituted without the customer's agreement | Order Processing |
| Orders can usually be changed before shipping; changes may alter the delivery fee | Order Processing |
| Damaged, faulty or wrong items are remedied (repair, replacement or refund) after review; FLICKER pays return cost and refunds the delivery fee for those items | Returns |
| FLICKER does not currently offer its own warranty; manufacturer warranties are passed on | Warranty |
| Reviews are moderated, limited to customers who received the product, and not removed just for being negative | Acceptable Use |
| Personal data is not sold; it is shared only with suppliers, delivery partners and service providers as needed; no personal data is sent to the exchange-rate provider | Privacy |
| Consent choices are remembered for 180 days (configurable in `/admin/cookies`, 30–395 days) | Cookie settings |
| `fk_currency` is a session cookie, kept up to 12 months only with functional consent | Cookie Policy |
| No analytics or marketing cookies are used | Cookie Policy |

## Decisions required (`[TO CONFIRM]` items in the drafts)
Every policy also needs the **full registered business address and RC number** (in the contact block).

### Terms and Conditions (`/policies/terms`)
- company registration (RC) number and registered office address.
- minimum age for placing orders.
- rule for showing earlier ("was") prices, for example the lowest price in the previous 30 days.
- any further limitation of liability, after legal review.
- courts with jurisdiction, after legal review.

### Privacy Policy (`/policies/privacy`)
- registered address; Data Protection Officer or contact, if appointed.
- update when an online payment provider is approved.
- minimum age (consistent with the Terms).
- whether marketing messages will be sent, and through which channels.
- categories of suppliers and delivery partners; transfers outside Nigeria and safeguards.
- retention periods for order and tax records, closed accounts, support messages and reviews.
- target time to respond to data-protection requests.
- data breach notification procedure, after legal review.

### Cookie Policy (`/policies/cookies`)
- update the lists, with provider names and durations, before enabling any analytics or marketing tool.

### Billing and Payment Policy (`/policies/billing`)
- whether prices include VAT, and how VAT is shown.
- currencies accepted for payment, if any other than naira.
- payment provider, when online payment starts (requires management approval; MPGS stays disabled).
- accepted payment methods and the company bank account details customers should expect.
- how long an unpaid order is held before it is cancelled.
- refund method and processing time.

### Shipping and Delivery Policy (`/policies/shipping`)
- states or areas that cannot be served; whether pickup points will be offered.
- zones, fees and included weight per zone (entered in `/admin/shipping`); free-delivery promotions.
- approved processing time and delivery estimate per zone, agreed with delivery partners.
- number of delivery attempts; whether the parcel may be left with a neighbour or security.
- what counts as "significantly late".
- whether a redelivery fee applies.

### Order Processing Policy (`/policies/order-processing`)
- whether confirmations will be sent by email or SMS (no messaging provider is set up yet).
- target time to contact customers after an order is placed.

### Returns and Refunds Policy (`/policies/returns`)
- days after delivery to report damaged, faulty or wrong items.
- whether change-of-mind returns are accepted; if yes the window, condition and who pays return delivery.
- exclusions (for example items used with food, opened consumables, personalised or final-sale items).
- inspection period.
- refund processing time; whether delivery fees are refunded for change-of-mind returns.

### Order Cancellation Policy (`/policies/cancellation`)
- whether any cancellation charge applies where a supplier has already processed the order.
- whether unpaid orders are cancelled automatically after a set time.
- refund processing time.

### Warranty and Product Care Policy (`/policies/warranty`)
- whether FLICKER will offer its own warranty on any products, and for how long.
- who pays transport for warranty repairs, and expected turnaround.
- exclusions to state (misuse, dropping, wrong voltage, unauthorised repairs, normal wear).

### Customer Complaints and Dispute Resolution (`/policies/complaints`)
- target time to acknowledge a complaint.
- target time to resolve or update the customer.
- role of the person who handles escalated complaints.
- legal review of escalation routes and any mediation or alternative dispute resolution.

### Acceptable Use Policy (`/policies/acceptable-use`)
- whether trade or bulk orders are accepted, and the contact for them.
- rules on incentivised reviews.

### Frequently Asked Questions (`/policies/faq`)
- no item of its own; it repeats only the contact block. Answers link to the policies above and must
  be checked again once those decisions are made.

## Cookie consent: how it works
- First visit: banner with **Accept all**, **Reject non-essential** and **Manage preferences**, and a
  link to the Cookie Policy. Closing or ignoring the banner is **not** consent; optional categories stay off.
- Categories: strictly necessary (always on), functional, analytics, marketing. Texts are edited in
  `/admin/cookies`; each save is kept as a new version.
- Choices can be changed or withdrawn at any time from **Cookie settings** in the footer.
- The choice is kept in the `fk_consent` cookie and every decision is recorded with a random id,
  the categories, the consent version and timestamps. **No IP address, device details or customer
  identity are stored.**
- Visitors are asked again when their choice expires, or when staff mark a settings change as
  **material** (for example before adding an analytics tool).
- Code that would load optional scripts must check `hasConsent('analytics' | 'marketing' | 'functional')`
  (`apps/storefront/src/lib/consent-client.ts`). No analytics or marketing tool is installed; adding one
  requires management approval and an update to the Cookie Policy.
