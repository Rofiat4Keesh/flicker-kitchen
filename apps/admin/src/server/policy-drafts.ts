/**
 * Initial DRAFT texts for the customer-facing policies. They are created once (if missing) when the
 * Admin Portal starts, always as drafts: nothing here is shown in the shop until authorised staff
 * edit, approve and publish it.
 *
 * Rules followed in these drafts (see docs/POLICY_REVIEW.md):
 * - Original wording, written for FLICKER KITCHEN SYNERGY LTD.'s current way of working
 *   (orders placed online, delivery fee and payment confirmed by our team, delivery within Nigeria).
 * - No delivery guarantees, refund timelines, warranty promises, prices or legal obligations are invented.
 *   Every business decision that is not yet confirmed is marked "[TO CONFIRM: ...]".
 *   A revision containing such a marker cannot be approved or published.
 * - Legal references are to be checked by a qualified Nigerian lawyer before publication.
 */

export const TO_CONFIRM_MARKER = '[TO CONFIRM';

const CONTACT = `- Email: [contact@flickerkitchensyn.com](mailto:contact@flickerkitchensyn.com)
- Phone / WhatsApp: [+234 907 129 1351](tel:+2349071291351)
- Address: Kubwa, Abuja, Nigeria [TO CONFIRM: full registered business address and RC number]`;

export type PolicyDraft = { slug: string; title: string; sortOrder: number; body: string };

export const POLICY_DRAFTS: PolicyDraft[] = [
  {
    slug: 'terms',
    title: 'Terms and Conditions',
    sortOrder: 10,
    body: `These terms apply when you use the FLICKER website or place an order with FLICKER KITCHEN SYNERGY LTD. ("FLICKER", "we", "us"). Please read them before ordering. By placing an order you confirm that you have read them.

## About us
FLICKER KITCHEN SYNERGY LTD. is a company in Nigeria that sells kitchen and home essentials online. [TO CONFIRM: company registration (RC) number and registered office address.]

Many of our products are sourced from, and may be dispatched by, carefully selected suppliers on our behalf. We remain your point of contact for every order.

## Using this website
- You must give accurate and complete information when you create an account or place an order.
- Keep your account password private. Tell us straight away if you think someone else has used your account.
- You must not misuse the website, for example by trying to access other people's information, interfering with its security or operation, or using it for anything unlawful.
- We may suspend an account that is used in breach of these terms.

## Products and prices
- We try to describe and photograph products accurately. Colours and finishes can look slightly different on different screens.
- Prices are shown in the currency displayed on the product page. The price that applies is the price shown when you place your order.
- If a price or description is clearly wrong because of an error, we will contact you before processing the order, and you may cancel it.

## How an order is made
1. You place an order on the website. This is an offer to buy the products in your order.
2. We send you an order number and a confirmation page. This confirms we have **received** your order, not that we have accepted it.
3. Our team contacts you to confirm availability, the delivery fee for your address and how to pay.
4. The contract between us is formed when we confirm that your order is accepted and payment has been arranged as agreed with you.

We may decline an order, for example if a product is unavailable, the delivery address cannot be served or payment cannot be confirmed. If you have already paid for an order we decline, we will refund that payment.

## Delivery, returns and cancellations
Delivery, returns, refunds and cancellations are explained in our [Shipping and Delivery Policy](/policies/shipping), [Returns and Refunds Policy](/policies/returns) and [Order Cancellation Policy](/policies/cancellation).

## Payment
How you can pay, and how payments are verified, is explained in our [Billing and Payment Policy](/policies/billing).

## Your statutory rights
Nothing in these terms removes or limits any right you have under Nigerian law, including the Federal Competition and Consumer Protection Act 2018, that cannot lawfully be excluded.

## Liability
We are responsible for loss or damage you suffer that is a foreseeable result of our breaking these terms or failing to use reasonable care, as required by law. [TO CONFIRM: any further limitation of liability, after legal review.]

## Privacy
How we use your personal information is explained in our [Privacy Policy](/policies/privacy) and [Cookie Policy](/policies/cookies).

## Changes to these terms
We may update these terms. The version that applies to your order is the one published on the website when you placed it. Each version shows its effective date.

## Governing law
These terms are governed by the laws of the Federal Republic of Nigeria. [TO CONFIRM: courts with jurisdiction, after legal review.]

## Contact us
${CONTACT}`,
  },
  {
    slug: 'privacy',
    title: 'Privacy Policy',
    sortOrder: 20,
    body: `This policy explains what personal information FLICKER KITCHEN SYNERGY LTD. collects when you use our website or order from us, why we use it, who we share it with and the choices you have. We aim to handle personal information in line with the Nigeria Data Protection Act 2023.

## Who is responsible for your information
FLICKER KITCHEN SYNERGY LTD. is responsible (the "data controller") for the personal information described here. [TO CONFIRM: registered address; name or contact of the person responsible for data protection.]

## Information we collect
- **Order and contact details:** your name, email address, phone number, delivery address and any note you add to an order.
- **Account details (if you create an account):** your name, email address, phone number, saved addresses, wishlist and a securely hashed version of your password. We never store your password in readable form.
- **Order history:** the products you ordered, prices, order status and our communications about your order.
- **Messages:** what you tell us when you contact customer support.
- **Technical information:** cookies and similar technologies described in our [Cookie Policy](/policies/cookies). Our consent records do not store your IP address or device details.

We do not currently take card payments on this website, so we do not receive or store your card details. [TO CONFIRM: update this section when an online payment provider is approved.]

## Why we use your information
- To process, deliver and support your order, and to contact you about it (this is necessary to perform our contract with you).
- To run your account, if you create one (contract).
- To keep our website and customers secure and prevent fraud (our legitimate interests and legal obligations).
- To keep records required by law, for example for tax and accounting (legal obligation).
- To send you marketing messages, only if you have agreed to receive them. You can opt out at any time (consent).

## Who we share it with
We only share what is needed:
- **Suppliers and delivery partners** who prepare and deliver your order receive your name, phone number and delivery address.
- **Service providers** who host and secure our website and systems, under appropriate agreements.
- **Authorities**, where the law requires it.

We do not sell your personal information. [TO CONFIRM: list of supplier and delivery partner categories; whether any data is transferred outside Nigeria and the safeguards used.]

## How long we keep it
We keep order records for as long as needed for the order, for customer support and for the period required by law. [TO CONFIRM: retention periods for order records, closed accounts and support messages.]

## Your rights
Subject to the Nigeria Data Protection Act 2023, you may ask us to:
- give you a copy of the personal information we hold about you;
- correct information that is wrong or incomplete;
- delete your information, where we are not required to keep it;
- restrict or object to certain uses of your information;
- withdraw any consent you have given (this does not affect what we did before you withdrew it).

To make a request, contact us using the details below. We may need to confirm your identity first. If you are not satisfied with our response, you may complain to the Nigeria Data Protection Commission.

## Security
Passwords are stored as one-way hashes, account sessions are protected, and staff access to customer information is limited by role. No system is completely secure, so please tell us at once if you suspect misuse of your account.

## Changes to this policy
We will publish any changes on this page with a new effective date.

## Contact us
${CONTACT}`,
  },
  {
    slug: 'cookies',
    title: 'Cookie Policy',
    sortOrder: 30,
    body: `This policy explains how FLICKER uses cookies and similar technologies (such as your browser's local storage) and how you can control them.

## What cookies are
Cookies are small files that a website stores in your browser. Some are needed for the website to work; others help remember your choices, measure how the site is used or support advertising.

## How we ask for your consent
When you first visit, we ask whether you accept non-essential cookies. You can **Accept all**, **Reject non-essential** or **Manage preferences** to choose individual categories. Closing the banner without choosing is not treated as consent. You can change or withdraw your choice at any time using **Cookie settings** at the bottom of every page.

We ask again when your choice expires or when we make a significant change to how we use cookies.

## Categories we use
### Strictly necessary
Needed for the website to work and to keep it secure. They cannot be switched off. They include:
- **fk_customer_session** – keeps you signed in to your account (30 days, or until you sign out).
- **fk_consent** – remembers your cookie choices.
- **fk_currency** – remembers the currency you chose to view prices in, for this visit. It is kept for up to 12 months only if you allow functional cookies.
- **Shopping cart (local storage)** – remembers the products in your cart on this device.

### Functional
Remember choices you make to improve your experience, such as your wishlist on this device. If you turn these off, the website still works but may not remember these choices.

### Analytics
Help us understand how visitors use the website so we can improve it. **We do not currently use analytics cookies.** If we start, they will only be used after you consent.

### Marketing
Used to show relevant advertising and measure campaigns. **We do not currently use marketing cookies.** If we start, they will only be used after you consent.

[TO CONFIRM: update the lists above before enabling any analytics or marketing tool, including the provider name and how long each cookie lasts.]

## Managing cookies in your browser
You can also delete or block cookies in your browser settings. Blocking strictly necessary cookies may stop parts of the website, such as signing in or checkout, from working.

## More information
See our [Privacy Policy](/policies/privacy) for how we handle personal information.

## Contact us
${CONTACT}`,
  },
  {
    slug: 'billing',
    title: 'Billing and Payment Policy',
    sortOrder: 40,
    body: `This policy explains how prices, charges and payments work when you order from FLICKER.

## Prices
- Product prices are shown on each product page in the displayed currency.
- The price that applies to your order is the price shown when you place it. Your order confirmation keeps a record of it.
- [TO CONFIRM: whether prices include VAT, and how VAT is shown.]

## Delivery charges
The delivery fee depends on your address and the products ordered. It is **not** included in the total shown at checkout. Our team confirms the delivery fee with you before you pay. See our [Shipping and Delivery Policy](/policies/shipping).

## Currency
Prices are shown in Nigerian Naira (₦) unless another currency is displayed. If we show prices in another currency for information, the currency you will actually be asked to pay in is stated on your order confirmation. [TO CONFIRM: currencies accepted for payment.]

## How to pay
Online card payment is **not yet available** on this website. After you place an order, our team contacts you to confirm the total and the payment method.

[TO CONFIRM: accepted payment methods (for example bank transfer, payment on delivery, card payment link) and the business bank account details customers should expect. FLICKER will never ask you to pay into a personal account.]

## Payment verification
We start preparing your order only after your payment has been confirmed by our team. Please keep your payment receipt or transfer reference until your order is delivered.

## Pending and failed payments
- If a payment is pending, we will hold your order until it is confirmed or until we agree next steps with you.
- If a payment fails, no order is processed. Contact us if money left your account for a payment that failed.
- [TO CONFIRM: how long an unpaid order is held before it is cancelled.]

## Refunds
Where a refund is due, it is made as described in our [Returns and Refunds Policy](/policies/returns) and [Order Cancellation Policy](/policies/cancellation). [TO CONFIRM: refund method (normally back to the original payment method) and expected processing time.]

## Fraud prevention
We may ask you to confirm your identity or payment before processing an order, and we may decline orders we reasonably believe are fraudulent.

## Contact us
${CONTACT}`,
  },
  {
    slug: 'shipping',
    title: 'Shipping and Delivery Policy',
    sortOrder: 50,
    body: `This policy explains where we deliver, how delivery charges are set and what to expect after you order.

## Where we deliver
We currently deliver to addresses within **Nigeria** only. We do not currently offer international delivery. [TO CONFIRM: any states or areas within Nigeria that cannot be served.]

## Delivery charges
Delivery fees depend on your location and your order. We do not show a delivery fee at checkout yet: our team confirms the fee with you **before** you pay, and you may cancel free of charge if you do not accept it.

## Delivery times
Delivery times depend on your location and on product availability from our suppliers. Our team will give you an estimated delivery time when confirming your order. Estimates are not guarantees. [TO CONFIRM: typical processing and delivery time ranges by area, once agreed with delivery partners.]

## Dispatch and tracking
- You can follow your order status on the website using your order number and email address on the [Track your order](/track) page, or in your account.
- When your order is dispatched, we update its status and, where available, add the carrier and tracking number.

## Receiving your order
- Please make sure someone is available at the delivery address and reachable on the phone number you gave.
- Check the package when it arrives. If it is visibly damaged, note this with the delivery agent if possible and contact us as soon as you can. See our [Returns and Refunds Policy](/policies/returns).

## Delays
Deliveries can sometimes be delayed by circumstances outside our control, such as weather, road conditions, public holidays or supplier delays. We will keep you informed and you may contact us at any time for an update.

## Incorrect or incomplete address
Please check your delivery details carefully. If the address or phone number is incorrect or incomplete and delivery fails, we will contact you to arrange redelivery. [TO CONFIRM: whether a redelivery fee applies.]

## Contact us
${CONTACT}`,
  },
  {
    slug: 'returns',
    title: 'Returns and Refunds Policy',
    sortOrder: 60,
    body: `We want you to be happy with your order. This policy explains when and how you can return a product and how refunds work. It does not affect your statutory rights under Nigerian law.

## Damaged, defective or incorrect products
If your product arrives damaged, does not work, or is not what you ordered:
1. Contact us as soon as possible after delivery with your order number, a description of the problem and photos.
2. Keep the product, its packaging and any accessories.
3. We will review your request and offer a suitable remedy, which may be a repair, replacement or refund.

[TO CONFIRM: time limit for reporting damaged, defective or incorrect items.]

## Change-of-mind returns
[TO CONFIRM: whether change-of-mind returns are accepted. If yes: the return window, the condition required (for example unused and in original packaging) and who pays return delivery.]

## Items that cannot be returned
[TO CONFIRM: any exclusions, for example items that have been used with food for hygiene reasons, unless faulty.]

## How to return a product
1. Contact us before sending anything back. We will confirm whether the return is accepted and how to return it.
2. Pack the product securely with its accessories and packaging.
3. Return or hand it over as instructed. Please keep any proof of return.

## Refunds
- Once we receive and check the returned product, we will tell you whether the refund is approved.
- Approved refunds are paid using the original payment method where possible, or another method agreed with you.
- [TO CONFIRM: refund processing time and whether delivery fees are refunded.]

## Contact us
${CONTACT}`,
  },
  {
    slug: 'cancellation',
    title: 'Order Cancellation Policy',
    sortOrder: 70,
    body: `This policy explains when and how an order can be cancelled.

## Cancelling before payment
You can cancel an order at any time before you pay. Contact us with your order number and we will cancel it. No charge applies.

## Cancelling after payment
- If your order has not yet been dispatched, contact us as soon as possible. If it can still be stopped, we will cancel it and refund your payment.
- Once an order has been dispatched, it can no longer be cancelled; you may be able to return it under our [Returns and Refunds Policy](/policies/returns).
- [TO CONFIRM: whether any cancellation charge applies after payment, for example where a supplier has already processed the order.]

## How to cancel
Contact us by email or phone with your order number and the email address used for the order. We will confirm the cancellation, and the order status on the website will show **Cancelled**.

## Cancellation by FLICKER
We may cancel an order if a product is unavailable, if we cannot deliver to your address, if payment cannot be confirmed, or if there is a clear error in the price or description. We will tell you why, and refund any payment you have made for the cancelled items.

## Refunds after cancellation
Refunds for cancelled paid orders are made as described in our [Billing and Payment Policy](/policies/billing). [TO CONFIRM: refund processing time.]

## Contact us
${CONTACT}`,
  },
  {
    slug: 'complaints',
    title: 'Customer Complaints and Dispute Resolution',
    sortOrder: 80,
    body: `If something has gone wrong, we want to hear about it and put it right. This policy explains how to make a complaint and what happens next.

## How to complain
Contact us with:
- your name and contact details;
- your order number, if your complaint relates to an order;
- what went wrong and what you would like us to do, with photos or documents if helpful.

${CONTACT}

## What happens next
1. We acknowledge your complaint and tell you who is handling it. [TO CONFIRM: target time to acknowledge a complaint.]
2. We look into it, which may include speaking to our supplier or delivery partner.
3. We tell you the outcome and what we will do. [TO CONFIRM: target time to resolve or update the customer.]

## Escalation
If you are not happy with our response, ask for your complaint to be reviewed by a manager. [TO CONFIRM: name or role of the person who handles escalated complaints.]

## If we cannot agree
If we cannot resolve your complaint, you may contact the Federal Competition and Consumer Protection Commission (FCCPC). For complaints about personal data, you may contact the Nigeria Data Protection Commission. Using our complaints process does not affect your legal rights.

[TO CONFIRM: legal review of escalation routes and any alternative dispute resolution.]`,
  },
  {
    slug: 'faq',
    title: 'Frequently Asked Questions',
    sortOrder: 90,
    body: `## Ordering
### How do I place an order?
Add products to your cart, go to checkout and enter your contact and delivery details. You will receive an order number straight away.

### Do I need an account?
No. You can check out as a guest. An account lets you see your order history, save addresses and keep your wishlist.

### Is my order confirmed when I place it?
Placing an order tells us what you would like. Our team then contacts you to confirm availability, the delivery fee and payment. See our [Terms and Conditions](/policies/terms).

## Payment
### Can I pay by card on the website?
Not yet. After you order, our team contacts you to confirm how to pay. See our [Billing and Payment Policy](/policies/billing).

### Which currency will I pay in?
Prices are shown in Nigerian Naira (₦) and the payment currency is stated on your order confirmation.

## Delivery
### Where do you deliver?
Within Nigeria. See our [Shipping and Delivery Policy](/policies/shipping).

### How much is delivery?
It depends on your address and order. Our team confirms the fee with you before you pay.

### How do I track my order?
Use the [Track your order](/track) page with your order number and email address, or sign in to your account.

## Returns and cancellations
### Can I cancel my order?
Yes, before it is dispatched. See our [Order Cancellation Policy](/policies/cancellation).

### My item arrived damaged. What should I do?
Contact us as soon as possible with your order number and photos. See our [Returns and Refunds Policy](/policies/returns).

## Account and privacy
### I forgot my password.
Contact customer support and we will send you a secure link to set a new password.

### How do you use my information?
See our [Privacy Policy](/policies/privacy) and [Cookie Policy](/policies/cookies). You can change your cookie choices at any time using **Cookie settings** at the bottom of every page.

## Still need help?
${CONTACT}`,
  },
];

export { DEFAULT_COOKIE_SETTINGS } from '@flicker/db/consent';
