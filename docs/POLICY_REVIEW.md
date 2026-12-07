# Policy review: assumptions and decisions required

_Status: drafts only. Nothing below is published in the shop. Each policy must be completed, approved and
published by authorised staff in the Admin Portal (`/admin/policies`)._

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

## Drafting approach
- The texts are **original** and written for how FLICKER works today: orders are placed online,
  our team confirms availability, the delivery fee and payment with the customer, nothing is charged
  online, and delivery is within Nigeria only.
- **Not invented:** delivery prices or times, refund timelines, warranty promises, payment methods,
  bank details, retention periods, liability limits or legal obligations. Each is a `[TO CONFIRM]` item.
- **Legal references** are limited to the Nigeria Data Protection Act 2023 (and the Nigeria Data
  Protection Commission) and the Federal Competition and Consumer Protection Act 2018 (and the
  FCCPC), stated in general terms. **A qualified Nigerian lawyer should review all texts before
  publication**, in particular the Terms (liability, jurisdiction), the Privacy Policy (lawful bases,
  rights, international transfers, retention) and the complaints escalation routes. This review is
  a management action; it has not been done.

## Conservative assumptions used in the drafts (please confirm or change)
| Assumption | Where |
| --- | --- |
| An order is an offer; the contract is formed when FLICKER confirms acceptance and payment is arranged | Terms |
| A paid order that FLICKER declines or cancels is refunded | Terms, Cancellation |
| Customers may cancel free of charge before paying, and before dispatch after paying (if it can still be stopped) | Cancellation |
| Customers may cancel free of charge if they do not accept the delivery fee quoted | Shipping |
| Damaged, defective or incorrect items are remedied (repair, replacement or refund) after review | Returns |
| Personal data is not sold; it is shared only with suppliers, delivery partners and service providers as needed | Privacy |
| Consent choices are remembered for 180 days (configurable in `/admin/cookies`, 30–395 days) | Cookie settings |
| No analytics or marketing cookies are used; the cart, sign-in and consent cookies are strictly necessary; the wishlist on the device is functional | Cookie Policy |

## Decisions required (`[TO CONFIRM]` items in the drafts)
Every policy also needs the **full registered business address and RC number** (in the contact block).

### Terms and Conditions (`/policies/terms`)
- company registration (RC) number and registered office address.
- any further limitation of liability, after legal review.
- courts with jurisdiction, after legal review.

### Privacy Policy (`/policies/privacy`)
- registered address; name or contact of the person responsible for data protection.
- update this section when an online payment provider is approved.
- list of supplier and delivery partner categories; whether any data is transferred outside Nigeria and the safeguards used.
- retention periods for order records, closed accounts and support messages.

### Cookie Policy (`/policies/cookies`)
- update the lists above before enabling any analytics or marketing tool, including the provider name and how long each cookie lasts.

### Billing and Payment Policy (`/policies/billing`)
- whether prices include VAT, and how VAT is shown.
- currencies accepted for payment.
- accepted payment methods (for example bank transfer, payment on delivery, card payment link) and the business bank account details customers should expect. FLICKER will never ask you to pay into a personal account.
- how long an unpaid order is held before it is cancelled.
- refund method (normally back to the original payment method) and expected processing time.

### Shipping and Delivery Policy (`/policies/shipping`)
- any states or areas within Nigeria that cannot be served.
- typical processing and delivery time ranges by area, once agreed with delivery partners.
- whether a redelivery fee applies.

### Returns and Refunds Policy (`/policies/returns`)
- time limit for reporting damaged, defective or incorrect items.
- whether change-of-mind returns are accepted. If yes: the return window, the condition required (for example unused and in original packaging) and who pays return delivery.
- any exclusions, for example items that have been used with food for hygiene reasons, unless faulty.
- refund processing time and whether delivery fees are refunded.

### Order Cancellation Policy (`/policies/cancellation`)
- whether any cancellation charge applies after payment, for example where a supplier has already processed the order.
- refund processing time.

### Customer Complaints and Dispute Resolution (`/policies/complaints`)
- target time to acknowledge a complaint.
- target time to resolve or update the customer.
- name or role of the person who handles escalated complaints.
- legal review of escalation routes and any alternative dispute resolution.

### Frequently Asked Questions (`/policies/faq`)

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
