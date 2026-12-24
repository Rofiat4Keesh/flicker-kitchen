# Development status

_Last updated: Step 24 (icon-only logo), 10 December 2026._

Status classifications follow `CLAUDE.md` §12. "Verified" means an automated test or a recorded
manual check actually ran in the cloud development environment (Node 22, PostgreSQL 16, disposable
databases). Nothing has been deployed.

## Step 1: monorepo foundation

| Area | Status | Evidence / notes |
| --- | --- | --- |
| npm workspaces (`apps/storefront`, `apps/admin`, `packages/db`) | Completed and verified | `npm install`, `npm run typecheck`, `next build` for both apps |
| Storefront moved without changing its look | Completed and verified | Same pages/components; `/` and `/shop` return 200 |
| Shared Prisma schema + client (`@flicker/db`) | Completed and verified | Both apps import it |
| Baseline migration `20261207000000_init` | Completed and verified | Applied with `prisma migrate deploy` to fresh databases |
| `/api/products` returns customer-safe fields only | Completed and verified | Integration test asserts no `supplierName`, `supplierSku` or `stockQuantity` |
| Lockfile, `engines` Node >= 20.9 | Completed and verified | `package-lock.json` committed |
| Deployment docs | Implemented but not verified | `docs/DEPLOYMENT.md`; not tried on Coolify (deployment not approved) |
| Dockerfiles | Not implemented | Waiting on DevOps |
| ESLint configuration | Not implemented | `@eslint/eslintrc` not approved |

## Step 2: Admin Portal v1 (`/admin`)

| Area | Status | Evidence / notes |
| --- | --- | --- |
| Additive migration `20261207010000_admin_auth` (`AdminUser`, `AdminSession`, `AdminRole`) | Completed and verified | Applied on top of the baseline; no existing table changed |
| Email + password sign-in, scrypt hashing (Node `crypto`) | Completed and verified | Unit tests (hash format, salt, wrong password, malformed hashes) and integration tests |
| Server-side sessions, hashed token, httpOnly/Secure/SameSite=Lax cookie on `/admin`, expiry, logout | Completed and verified | Integration tests check cookie attributes, the SHA-256 token hash in the DB, expiry and logout |
| Login rate limiting | Completed and verified | 5 failures per IP and account, 20 per IP, 25 per email, over 15 min; returns 429 + Retry-After. In-memory, one process |
| CSRF protection (same-origin check on every state-changing request) | Completed and verified | Integration tests: foreign or missing Origin → 403 |
| **Admin sign-in fix (preview host):** the session cookie was always `Secure` in production, so browsers dropped it on the plain `http://` Coolify preview and sign-in looped back to the login page. The cookie now follows the visitor's protocol (`X-Forwarded-Proto`), and the login form reports clearly if the browser still refuses the cookie | Completed and verified | Integration test (http → no Secure flag and the session works; https → Secure). Browser test over `http://localhost:3000/admin` with a production build |
| Database tables created automatically at admin start (`scripts/migrate-on-start.mjs` → `prisma migrate deploy`, non-destructive; `AUTO_MIGRATE=false` to disable) | Completed and verified | `npm start` on an empty database applied all 3 migrations |
| Initial **Super Admin** and **Admin** provisioning from environment variables at start-up (`src/instrumentation.ts`, `src/server/provision.ts`; also `npm run admin:bootstrap`). Idempotent; never overwrites an existing account; passwords never logged; temporary password must be changed at first sign-in | Completed and verified | Integration test (create, re-run with other values → unchanged, weak values rejected). Start-up log shows both created; log contains no password |
| Forced password change at first sign-in and after an admin reset (`/admin/change-password`; every other page and API is blocked until done; the new password must differ) | Completed and verified | Integration tests and a browser walkthrough for both accounts |
| Six roles enforced server-side (API + pages): Super Admin, Admin, Product Manager, Order Manager, Finance Manager, Support Staff. Existing Owner/Staff accounts were renamed in place to Super Admin/Admin by migration `20261208000000_admin_roles` (no data rewritten) | Completed and verified | Unit tests of the matrix; integration tests per role (403 / `/forbidden`); upgrade test on a database with old Owner/Staff rows |
| Admin user management: Super Admin manages everyone; Admin manages only Product/Order/Finance/Support staff; self-protection; last-Super-Admin guard | Completed and verified | Integration tests (Admin gets 403 on Super Admin/Admin accounts; sessions revoked on role change, reset and deactivation) |
| Own password change (`/account`) | Implemented but not verified | Built and type-checked. No automated test yet; not exercised in the browser |
| Dashboard (orders by status, product counts, low stock, recent orders, customers) | Completed and verified | Integration test checks real counts and recent orders; browser check |
| Products CRUD (all fields, status, flags, category, admin-only supplier fields) | Completed and verified | Integration lifecycle test (draft → active → visible in shop → archived → deleted); browser check |
| Deleting ordered products blocked (archive instead) | Completed and verified | Integration test |
| Categories CRUD (delete blocked while products are assigned) | Completed and verified | Integration test |
| Product images: upload (JPEG/PNG/WebP detected from file bytes), reorder, alt text, delete | Completed and verified | Unit and integration tests: never overwrites, rejects SVG/fake files, blocks path traversal, deletes the file |
| Images served to the storefront from `UPLOAD_DIR` | Completed and verified | Integration test (byte-identical response). Browser check: the storefront `/shop` card loads the uploaded image through `next/image` |
| Inventory list, low-stock filter, add/remove/set stock (never below 0) | Completed and verified | Integration test; browser check |
| Orders list with filters (status, payment, date, search), detail, fulfilment status updates | Completed and verified | Integration tests: PAID → PROCESSING → SHIPPED → DELIVERED, no skipping or going back, cancel only unpaid PENDING orders |
| No payment actions (cannot set PAID or REFUNDED) | Completed and verified | Integration test |
| Customers read-only list and detail | Completed and verified | Integration test (PATCH → 405) |
| Settings (Super Admin only, read-only system status, no secrets) | Completed and verified | 200 for Super Admin, `/forbidden` for Admin |
| One address: shop at `localhost:3000`, Admin Portal at `localhost:3000/admin` (Storefront forwards `/admin` to the separate admin app); one command `npm run dev` / `npm start` | Completed and verified | All 31 integration tests run through `<storefront>/admin`; browser check in dev mode; start/stop checked |
| Windows local preview (`start-preview.bat`, `docs/LOCAL_PREVIEW.md`) | Implemented but not verified | Could not be run in the Linux development environment |
| Storefront `/` and `/shop` read active products from the DB | Completed and verified | Integration test: a product edited in admin shows on `/shop` and `/` |
| Storefront buttons: Add to cart (cards and product page, with quantity), cart badge, View cart, product pages `/products/[slug]`, wishlist, search, category / new-arrival filters, mobile menu, footer links | Completed and verified | Integration tests (`storefront.test.ts`) and Playwright click-through on production builds, no page errors |
| Cart: stored in the browser (product ids and quantities only), **priced on the server** (`POST /api/cart/quote`); browser prices ignored; draft, archived and unknown products dropped; stock checked without revealing quantities | Completed and verified | Integration tests (price tampering, removal, stock change in admin reflected immediately, invalid input → 400) |
| Out-of-stock products cannot be added | Completed and verified | Integration test and browser check |
| Checkout and payment | Superseded by Step 3 (checkout works without online payment; Paystack still requires approval) | See Step 3 |
| Customer sign-in and accounts (`/account`) | Superseded by Step 3 | See Step 3 |
| Shipping, returns and FAQ pages | Superseded by Step 4 | `/shipping`, `/returns`, `/faq` now redirect to the managed policy pages |
| Demo products (`npm run db:seed:demo`; SKU `DEMO-…`, supplier `DEMO FIXTURE`; refuses `NODE_ENV=production`) | Completed and verified | Ran twice on a fresh database (idempotent). The Windows preview runs it only when there are no products |
| Brand identity applied to both apps: Deep Indigo #0F2D3A, Vibrant Orange #FF7A00, Warm Cream #FFF6ED, Soft Grey #E6E8EB, Sage #9CB39E; Manrope headings and Inter body (self-hosted woff2, SIL OFL, no font CDN); flame logo mark as inline SVG; slogan “Smarter Kitchen & Home Essentials for Everyday Living.” | Completed and verified (visual) | Both builds pass; screenshots of the home page, product page, admin login and dashboard; fonts confirmed loaded in the browser. Accessibility choice: orange buttons use Deep Indigo text (5.5:1 contrast) instead of white (2.9:1, fails WCAG AA); orange text on light backgrounds uses a darker shade #B35500 |
| Responsive layout | Completed and verified (visual) | Desktop 1366 px and iPhone 13 screenshots, mobile menu |
| Accessibility | Partially implemented | Labelled controls, field errors linked to inputs, live regions, skip link, `aria-current`, focus rings. No automated audit (axe or Lighthouse) or screen-reader test yet |

## Step 3: checkout, orders and customer accounts

No online payment is taken. Orders are created as **Pending / Unpaid**, the delivery fee is shown as
"to be confirmed" (no delivery prices were invented), and staff confirm fee and payment with the customer.

| Area | Status | Evidence / notes |
| --- | --- | --- |
| Additive migration `20261208010000_checkout_accounts` (customer password/sessions/resets/addresses, wishlist, `StockMovement`, `OrderEvent`, new order contact/tracking columns). Nothing dropped or rewritten | Completed and verified | Applied by `migrate deploy` on fresh databases and on the demo database at start-up |
| Guest and signed-in checkout (`POST /api/checkout`): prices read from the database, one transaction, stock deducted with a conditional update (never negative), duplicate submissions return the same order (idempotency key), CSRF check | Completed and verified | Integration tests (price tampering, not enough stock, inactive product, idempotency, CSRF, validation); browser walkthrough |
| Nigeria-only delivery address with state list; recipient name defaults to the contact name | Completed and verified | Browser walkthrough (defect 5 below) |
| Order confirmation page (guest link carries a secret token; only its hash is stored) and order tracking by order number + email (`/track`) | Completed and verified | Integration tests and browser walkthrough |
| Customer accounts: register (upgrades an earlier guest record), sign in/out, profile, password change, address book, order history, wishlist synced to the account; separate `fk_customer_session` cookie (hashed token, 30 days), rate-limited sign-in | Completed and verified | Integration test (full account journey) and mobile browser walkthrough |
| Password reset: no email service is configured, so support staff create a one-time link in the Admin Portal (`customers:support`); the link expires and cannot be reused | Completed and verified | Integration test. Email delivery needs an approved provider |
| Admin order detail: contact details, delivery address, activity history, internal notes, stock movements, carrier and tracking number when shipped | Completed and verified | Integration tests; browser check |
| Cancelling an order returns stock exactly once; every stock change (orders and staff adjustments, with reason and staff member) is recorded and shown per product | Completed and verified | Integration tests; browser walkthrough (stock 11 → 12 after cancel) |
| Customer password hashes never leave the server (admin APIs return a `registered` flag instead) | Completed and verified | Integration test |
| Terms / shipping / returns / privacy links at checkout | Completed and verified | Pages exist (Step 4); they show a “being prepared” notice until a version is published |

## Step 4: policies, cookie consent and audit log

| Area | Status | Evidence / notes |
| --- | --- | --- |
| Additive migration `20261208020000_policies_consent` (`Policy`, `PolicyRevision`, `CookieSettingsRevision`, `CookieConsent`, `AdminAuditLog`) | Completed and verified | Applied by `migrate deploy` on fresh databases and at start-up on the demo database |
| Nine policy drafts created at admin start-up if missing (Terms, Privacy, Cookie, Billing and Payment, Shipping and Delivery, Returns and Refunds, Order Cancellation, Complaints and Disputes, FAQ). Original text; unconfirmed business decisions marked `[TO CONFIRM]` | Implemented, **requires management approval and legal review** | Start-up log “Created 9 draft policies”; integration test. Decisions listed in `docs/POLICY_REVIEW.md` |
| Policy workflow in `/admin/policies`: create, edit and save drafts, preview, revision history, approve, publish, unpublish, effective dates, view previous versions; one open draft at a time; approved versions locked; approval refused while `[TO CONFIRM]` remains | Completed and verified | Integration test (full lifecycle, locking, conflicts) and browser walkthrough |
| Storefront `/policies` and `/policies/[slug]`: only the published version is shown, with effective date and version; table of contents; unpublished → “being prepared” notice; unknown → 404 | Completed and verified | Integration tests; browser check |
| Policy text cannot inject HTML or unsafe links (rendered as React elements; only `/`, `https://`, `mailto:`, `tel:` links) | Completed and verified | Unit tests and integration test with `<script>`, `<img onerror>` and `javascript:` links |
| Footer: Policies column, FAQs and **Cookie settings**; checkout and registration link to the policies | Completed and verified | Integration test; browser check |
| Cookie banner (Accept all / Reject non-essential / Manage preferences, Cookie Policy link); four categories; dismissing is not consent; change or withdraw from the footer; confirmation message; desktop and mobile | Completed and verified | Browser walkthrough (desktop and iPhone 13), integration tests |
| Consent stored in `fk_consent` + a server record per decision (random id, categories, consent version, timestamps, expiry); no IP, device or customer data | Completed and verified | Integration test checks the stored columns |
| Re-prompt on expiry or when staff mark a settings change as material | Completed and verified | Unit and integration tests |
| Optional features respect consent: the device wishlist is stored only with functional consent and removed on withdrawal. No analytics or marketing tools are installed | Completed and verified | Browser walkthrough |
| `/admin/cookies`: category and banner texts, consent duration, material-change flag, settings history, anonymous consent statistics and recent records | Completed and verified | Integration tests; browser check |
| Audit log (`/admin/audit`, Super Admin and Admin): policies, cookie settings, admin users, products and order status changes. No passwords or tokens recorded | Completed and verified | Integration tests |
| Permissions: `policies:manage` and `policies:publish` (Super Admin, Admin), new `audit:view` (Super Admin, Admin); other roles get 403 / `/forbidden` | Completed and verified | Integration test per role |

## Step 5: NGN / USD currency

| Area | Status | Evidence / notes |
| --- | --- | --- |
| Additive migration `20261208030000_currency` (`ExchangeRate`, `StoreSetting`; nullable `usdRateAtOrder`, `exchangeRateSource`, `exchangeRateObservedAt`, `displayCurrency` on `Order`) | Completed and verified | Applied on fresh databases and at start-up on the demo database |
| `/admin/currency` (Super Admin, Admin, Finance Manager; new `pricing:manage`): record NGN-per-USD rate with **source and date** (no rate built in or fetched), history, switch US dollar display on/off (refused without a rate); audited | Completed and verified | Integration tests (validation, future dates, permissions, CSRF, audit); browser walkthrough |
| Shop: currency switcher appears only when USD display is on; catalogue, product, cart and wishlist prices shown in the chosen currency, converted amounts marked “≈” with the rate, source and date, and “You will be charged in ₦” | Completed and verified | Browser walkthrough (₦68,500 → ≈ $45.67 at a test rate of 1,500) |
| Checkout and orders stay in the product currency (normally ₦); checkout adds the approximate converted total | Completed and verified | Integration test and browser walkthrough |
| Each order snapshots the rate in effect (rate, source, date) and the currency the customer viewed; recording new rates never changes existing orders | Completed and verified | Integration test (order keeps 1,500 after a new 1,800 rate); order page states the rate at the time |
| Display preference cookie `fk_currency`: session-only, kept 12 months only with functional consent; listed in the Cookie Policy draft | Implemented but not verified | Built; persistence with consent not covered by an automated test |
| Products priced in USD | Implemented but not verified | Supported by the schema and conversion helper; no USD-priced product exercised in tests |

## Step 6: product reviews and SEO

| Area | Status | Evidence / notes |
| --- | --- | --- |
| Additive migration `20261208040000_reviews` (`Review`, `ReviewStatus`) | Completed and verified | Applied on fresh databases |
| Verified-purchase reviews: only a signed-in customer with a **delivered** order containing the product can review it; one review per product; 1–5 stars, optional title, text; rate limited | Completed and verified | Integration test (signed out 401, not purchased 403, pending order 403, delivered 201, duplicate 409, validation 400) |
| Reviews published only after staff approval; shown with first name and last initial, never the email | Completed and verified | Integration test |
| `/admin/reviews` moderation (Super Admin, Admin, Product Manager, Support Staff; new `reviews:moderate`): waiting / published / rejected, publish or reject, audited | Completed and verified | Integration test (Finance Manager 403) |
| **Reviews cannot happen in practice yet**: orders cannot reach Delivered because payment confirmation is not enabled (see “Requires management approval”) | Blocked | Test uses a clearly marked fixture to set Delivered |
| `robots.txt` (blocks admin, API, account, checkout, cart, order, wishlist, track) and database-driven `sitemap.xml` (active products and published policies only) | Completed and verified | Integration test (drafts and unpublished policies never listed) |
| Canonical URLs per page, product Open Graph data, JSON-LD `Product` (real fields; `aggregateRating` only from approved reviews) and `Organization` (contact details already on the site) | Completed and verified | Integration tests parse the JSON-LD |

## Step 7: dashboard analytics

| Area | Status | Evidence / notes |
| --- | --- | --- |
| Sales for 7 / 30 / 90 days: orders placed, value placed (unpaid included, cancelled excluded), average order, **paid revenue (confirmed payments only)**, top products, new customers, registered accounts, reviews waiting, orders by week. Per currency, never converted | Completed and verified | Integration test compares figures with database counts; browser check |
| Sales figures hidden from roles without order access (Product Manager) | Completed and verified | Integration test |

## Step 8: product publishing, image management, no placeholders, Pending payment

| Area | Status | Evidence / notes |
| --- | --- | --- |
| Add product with details, price, currency, category, stock, status and **images at creation** (several files); Active publishes it to the shop immediately | Completed and verified | Playwright walkthrough; integration test (draft hidden → Active visible in /shop, category filter and product page → Archived hidden) |
| Image management: upload several, **replace** (same record, position and alt kept, old file deleted), **make main**, reorder, alt text, delete | Completed and verified | Integration test for replace (auth, invalid file, missing image, file swap, audit entry); Playwright walkthrough |
| "View in shop" link on Active products in the Admin Portal | Completed and verified | Playwright walkthrough |
| Removed all placeholder content: starter sample products, Unsplash hero and category photos, stock photos in demo fixtures, Unsplash image host | Completed and verified | Integration test: with no active products, home and shop show "New products are coming soon" and no sample items; home categories come from the database |
| Orders labelled **Pending payment / Unpaid** in shop, account, tracking and Admin Portal; no payment is simulated | Completed and verified | Playwright: guest order shows "Pending payment"; admin list shows "Pending payment · Unpaid" |
| MPGS kept disabled (no code, no variables) until credentials are issued | Completed | `docs/DEPLOYMENT.md` |

## Step 9: header, merchandising, shipping zones, multi-currency, policies set 2

| Area | Status | Evidence / notes |
| --- | --- | --- |
| Responsive header: service bar, sticky logo/search/actions row, category nav from the database, SVG icon set, tooltips, badges, mobile search and drawer (dialog, Escape closes, rendered in a portal) | Completed and verified | Playwright desktop + mobile; defect 7 fixed |
| Currency selector: popover listbox NGN/USD/GBP/EUR, only currencies switched on by staff and with a rate are offered | Completed and verified | Playwright (≈ £13.33 for ₦28,000 at ₦2,100/£); integration test |
| Branded favicon (`icon.svg`) and Apple touch icon, both apps | Completed and verified | `/icon.svg` 200 image/svg+xml, `/apple-icon` 200 image/png, `<link rel="icon">` present |
| Homepage merchandising from real data only: spotlight product, trust strip, category tiles with counts, Deals (real compare-at prices), Customer favourites (featured), New arrivals, per-category rails, More to discover; product cards with discount %, stock state and ratings from approved reviews; shop sort and Deals filter; related products on the product page | Completed and verified | Playwright; integration tests (storefront, empty catalogue) |
| "Missing products/images from Admin": publish toggle and "In shop" column (Visible / No image yet / Out of stock / Hidden), clearer status labels, Settings "Shop visibility check" (missing upload files, client-side image fetch test), image fallback in the shop | Implemented and verified locally | Integration test (publish toggle, permissions, audit). Production cause likely products left as Draft and/or Storefront and Admin not sharing `UPLOAD_DIR`; the check in Settings shows which |
| Hybrid shipping: zones of Nigerian states (one active zone per state) with staff-entered base fee, included kg, fee per extra kg, volumetric divisor and approved estimate; product weight and dimensions; chargeable kg = max(actual, L×W×H/divisor); fee shown on the product page and at checkout, re-checked inside the order transaction, snapshotted on the order; otherwise "to be confirmed" | Completed and verified | Unit tests; integration test (CRUD, overlap, permissions, audit, quote API, checkout fee 7,100 on 13.5 kg, TBC cases, snapshot survives zone deletion); Playwright (₦2,360 on 3.2 kg, total ₦30,360) |
| No delivery fees or estimates are built in; international delivery stays off | Completed | Zones accept Nigerian states only; fees/estimates come from `/admin/shipping` |
| Exchange rates NGN/USD/GBP/EUR: manual rates (Finance), optional automatic rates from a configurable provider with 25% jump guard and failure back-off; manual overrides automatic per currency unless staff choose automatic; all offered rates snapshotted on orders | Completed and verified | Unit tests; integration tests against a local mock provider (refresh, override priority, jump skipped, HTTP error and wrong base reported, GBP order snapshot) |
| Automatic rates in production | Requires management approval | Off by default; turning it on contacts `FX_AUTO_SOURCE_URL` (default open.er-api.com). Provider choice/attribution needs approval |
| Payments test-only: orders Pending payment / Unpaid, nothing charged, MPGS disabled | Completed and verified | Integration + Playwright |
| 12 policies rewritten (set 2) with Order Processing, Warranty and Product Care, and Acceptable Use added; undecided rules marked `[TO CONFIRM]` (cannot be approved); untouched system drafts refreshed on start, staff-edited ones never changed | Completed and verified (as drafts) | Unit + integration tests; demo DB: 3 created, 8 refreshed, 1 staff-edited draft kept. Decisions listed in `docs/POLICY_REVIEW.md` |
| Customer journey: register, wishlist, basket, checkout with delivery fee, Pending payment confirmation, tracking, account history | Completed and verified | Playwright mobile walkthrough, no page errors |

## Step 10: finishing PR #4 (image fallback, zone template, legal review pack)

| Area | Status | Evidence / notes |
| --- | --- | --- |
| Storefront serves uploaded images even without a shared volume (server-side fallback to the Admin service, validated paths, image bytes checked, no chaining) | Completed and verified | Integration suite now runs the Storefront with its own empty `UPLOAD_DIR`; image and optimizer requests pass through the fallback |
| Shipping quick start: six geopolitical zones created inactive with no fees or estimates | Completed and verified | Unit test (all 37 states once); integration test (permissions, idempotent, inactive zones unused) |
| Shipping fees, estimates and carriers | Blocked: needs business figures | Not invented; staff enter them in `/admin/shipping` |
| Legal review pack generated from the drafts, with lawyer questions and decision checklist | Completed and verified | `docs/legal-review/POLICIES_FOR_LEGAL_REVIEW.md`; unit test checks it is current |
| Policy decisions, legal review, publication | Requires management approval | 58 checklist items |
| Exchange rates in production | Blocked: needs production Admin access and the approved rate source | Steps in `docs/DEPLOYMENT.md` |
| Production deployment and live verification | Blocked | No Coolify access from this environment; see final report |

## Step 11: end-to-end audit and fixes

| Area | Status | Evidence / notes |
| --- | --- | --- |
| Automated crawl of Storefront and Admin Portal (signed in) at 1366 px and 375 px: 302 page loads, status codes, console errors, broken images, horizontal overflow, one h1 per page | Completed and verified | No issues found by the crawler |
| Defect 8: header category menu frozen at build time on prerendered pages (`/cart`, `/contact`, `/track`, `/wishlist`, account pages); empty after a Coolify build against an empty database | Fixed and verified | Storefront renders per request (root layout); integration test checks the live menu on 7 pages |
| "New products are coming soon" diagnosis: shown only when the Storefront's query succeeds with zero Active products (a database error shows a different message). Causes: products still Draft (the default), or the Storefront on a different `DATABASE_URL` | Completed and verified | New `/api/health` (active count + one-way catalogue fingerprint); Admin dashboard explains the empty shop and runs a shop connection check; Settings shows the same check. Integration tests |
| Defect 9: dashboard figures overflowed their cards on phones | Fixed and verified | Whole-naira summary figures, responsive size; screenshot at 375 px |
| Defect 10: wide Admin tables gave no hint that they scroll on phones and could not be scrolled by keyboard | Fixed | Hint on small screens; table region focusable |
| Audit log now covers categories (create/update/delete), image upload/reorder/delete and customer password links (the link itself is never logged) | Completed and verified | Integration tests |
| Integration script refuses to start when the mock rate port is busy | Completed | Found when a local demo held port 3199 |
| Full customer journey on the new builds (admin setup, shop, mobile register → wishlist → basket → checkout with delivery fee → Pending payment → tracking → account) | Completed and verified | Playwright, no page errors |

## Step 12 (PR #6): Admin sidebar and mobile layout

| Area | Status | Evidence / notes |
| --- | --- | --- |
| Defect 11: on laptop screens 680 px tall or less, the sidebar's account box and Sign out were pushed off-screen and unreachable | Fixed and verified | Sidebar link list scrolls on its own; Sign out visible at 1366×680 and 1280×600 |
| Sidebar redesign: sections (Overview, Sales, Catalogue, Store setup, Administration) shown per role, icons, active state, avatar, "View shop" link | Completed and verified | Integration test (Product Manager sees only Catalogue; Super Admin sees all five) |
| Mobile Admin menu: slide-in drawer over the page, Escape and backdrop close it, page scroll locked, closes on navigation | Completed and verified | Playwright at 375×700 |
| Defect 12: several Admin pages (dashboard, inventory, order and customer details, users, policies, categories, currency) were wider than a phone screen, so the browser zoomed out | Fixed and verified | Grid items may shrink; table scroll boxes contain their hidden labels. Crawler now compares the layout width with the device width: 0 issues on 308 page loads |

## Step 13 (PR #7): hero, published policies, approved shipping, international, parcels

| Area | Status | Evidence / notes |
| --- | --- | --- |
| Homepage hero restored: full-width photo (woman in FLICKER apron, kitchen), indigo gradient behind the unchanged headline and CTAs; image banner above the text on phones | Completed and verified | Playwright 1440×900 and iPhone 13: image loads, no horizontal overflow, no page errors. Image is `public/images/hero-kitchen.webp`, cropped from the repository's brand moodboard (low-resolution source, upscaled 2×: replace with the original photo file when available) |
| 12 policies published (system text set 3, no `[TO CONFIRM]` markers) on management instruction; recorded as "not a legal review" | Completed and verified | Integration tests: all 12 have an APPROVED published version; shop shows the text; system publishing runs once and never replaces a staff version |
| Seven approved Nigerian zones applied automatically on start (Lagos ₦4,000 … Northwest & Northeast ₦15,000), every state exactly once | Completed and verified | Integration + unit tests (37 states, 7 zones) |
| Fee = zone base × weight-band multiplier (≤2 kg ×1, ≤5 ×1.5, ≤10 ×2, ≤20 ×3, above 20 kg manual quotation); chargeable weight = max(actual, L×W×H ÷ 5000) | Completed and verified | Unit tests; integration: 1.5 kg Lagos ₦4,000, 3 kg ₦6,000, 6 kg FCT ₦20,000, 13.5 kg Kano ₦45,000, 21 kg → quotation |
| Bands editable in Admin; Express exists per zone but is off on every approved zone | Completed and verified | Integration test |
| International: country selection at checkout, allowed-countries setting, quotation by default (no rates invented), customs notice, preferred courier, international zones with staff-entered verified rates and optional express | Completed and verified | Integration test (Ghana quotation, restriction refused server-side, verified zone rate charged, express) + Playwright checkout |
| Staff delivery quotation on an order (updates fee and total, audited) | Completed and verified | Integration test |
| Suppliers, dispatch locations, couriers (tracking link template) | Completed and verified | Integration test |
| Multiple parcels per order: items allocated once, supplier/location per parcel, tracking number and link, parcel statuses, order status synced, delivery fee charged once; customers see parcels and tracking (no supplier details) | Completed and verified | Integration test; Playwright admin order page |
| Dispatch of parcels requires a confirmed payment | Implemented and verified (blocked in practice) | No payment can be confirmed while payments are disabled, so parcels can be packed but not shipped |

## Step 14 (PR #8): sandbox payments, dispatch gate, policy tables

| Area | Status | Evidence / notes |
| --- | --- | --- |
| Paystack sandbox payments: "Pay now" on unpaid orders (order page and tracking page), Paystack checkout, return page and signed webhook; result always verified server-side with Paystack; amount and currency must match exactly; idempotent; failed and mismatched payments never mark an order paid | Implemented and verified against a local Paystack mock | Integration tests (`payments.test.ts`), unit tests. **Not tested against real Paystack:** no test key was provided |
| Only `sk_test_` keys are accepted; live keys are refused | Completed and verified | Unit test |
| Orders awaiting a delivery quotation cannot be paid until staff set the fee | Completed and verified | Integration test |
| Dispatch (parcel shipped/delivered, order Processing/Shipped/Delivered) requires a verified payment; test-mode payments do not unlock dispatch unless `PAYMENTS_ALLOW_TEST_DISPATCH=true` | Completed and verified | Integration + unit tests |
| Admin order page: test-payment banner, dispatch rule, payment attempts | Completed and verified | Integration test |
| Policy pages: tables (shipping zones, weight bands, privacy data table) render as responsive tables (cards on phones); refreshed policy page styling; "Skip to content" link only appears for keyboard focus | Completed and verified | Unit + integration tests; Playwright 1280 px and iPhone 13, no horizontal overflow |
| International shipping rates | Provisional (Step 17) | Provisional rate published on management instruction; still no verified courier rate |
| High-resolution hero photo | Blocked | Only the 1536×1024 brand moodboard exists; the hero is cropped from it. The original photo file is needed |

## Step 15 (PR #9): hero photo, Paystack readiness

| Area | Status | Evidence / notes |
| --- | --- | --- |
| Hero photo re-cropped from the brand moodboard so the orange pot (left) and flowers (right) are fully in frame; shown whole at every width (banner on phones/tablets, split layout with the photo bleeding to the right edge on large screens) | Completed and verified | Playwright at 1440, 1024, 768 px and iPhone 13: photo box ratio equals the image ratio (2.228), so nothing is cropped or covered; integration test checks the hero renders. Source is still the 1536×1024 moodboard (photo region about 720×324 px, upscaled 2×) |
| Footer email overflowed the page at 1024 px | Fixed and verified | No horizontal overflow at any tested width |
| Paystack sandbox readiness shown in Admin → Settings (key status, dispatch rule, live payments refused) with setup steps | Completed and verified | Integration test |
| International shipping rates | Blocked | FedEx's official Nigeria export rate sheet (from 5 January 2026, priced in USD) exists, but this environment could not read it; no other verified source found. International orders stay on staff quotation |

## Step 16 (PR #10): every state priced at checkout, balanced homepage hero

| Area | Status | Evidence / notes |
| --- | --- | --- |
| Some states showed "delivery rate unavailable". Causes: (1) start-up skipped the approved zones when any active domestic zone existed, leaving states uncovered; (2) state names were matched exactly ("FCT", "Abuja", "Akwa-Ibom", "Cross River State" matched no zone); (3) a zone without a fee could shadow a priced zone listing the same state; (4) products priced in another currency were refused a zone quote | Fixed and verified | `canonicalState()` normalises names and aliases (stored canonically on orders); `zoneForState()` prefers a zone with a fee; the currency gate was removed (delivery is always charged in NGN); start-up repairs any unpriced state once (config v2). Integration test quotes all 37 states for both an NGN-priced and a USD-priced product: every one returns QUOTED with zone, fee, estimate and NGN. Checkout with "FCT" stores "Federal Capital Territory" at ₦10,000 and "3–6 business days". A repair test deactivates Ogun and removes the Lagos fee, then checks the admin page reports 2 gaps and start-up fixes exactly Lagos and Ogun |
| Admin → Shipping "State check" table (zone, fee, estimate, status for all 37) | Completed and verified | Integration test: "State check: 37 of 37 priced at checkout" |
| Homepage hero had a large empty indigo band beside a small photo | Fixed and verified | Split layout now starts at 1280 px with a wider photo column and no minimum height, so photo and text are about the same height (1440 px: section 404 px, photo 773×347, text 324). Below 1280 px the photo is a full-width banner above the text. Playwright at 1920, 1440, 1280, 1024, 768 px and iPhone 13: photo box ratio equals the image ratio (2.228), so the woman, apron, pot and flowers are not cropped; no overflow, no page errors |
| Orders date-filter test failed after 23:00 UTC | Fixed (test only) | The filter correctly uses the Lagos (UTC+1) day; the test now does too |

## Step 17 (PR #11): MPGS test-mode payments, provisional international rates

| Area | Status | Evidence / notes |
| --- | --- | --- |
| Payments: MPGS (Mastercard Payment Gateway Services) Hosted Checkout replaces Paystack (management decision: "MPGS only"). Server creates the session (INITIATE_CHECKOUT); browser opens the MPGS payment page with Checkout.js; the return page and notifications are verified with Retrieve Order (CAPTURED, exact amount, NGN, our order ID) before an order is marked Paid. Only TEST merchant profiles are accepted; any other merchant ID is refused | Implemented and verified against a local mock gateway | Unit tests (config refusal, request format and auth, outcome rules incl. partial capture and AUTHORIZED not paid, notification secret). Integration tests: pay → return → Paid (test mode) once; forged resultIndicator ignored while MPGS says pending; notification needs the secret; failed and mismatched payments not paid; retry gets a new MPGS order ID; quotation orders cannot pay. Playwright: real checkout → "Pay now" → mock Checkout.js → return → "payment confirmed (MPGS test mode)". **Not tested against the real MPGS test gateway: no merchant credentials were provided**, so the request/response format follows the MPGS REST API documentation and has not been confirmed by a live sandbox call |
| Dispatch gate (unchanged rule) | Completed and verified | Test-mode payments never unlock dispatch unless PAYMENTS_ALLOW_TEST_DISPATCH=true |
| Provisional international delivery rate (management instruction: references Jumia, Jiji, Temu). New "all other countries" international zone type; start-up creates "International (provisional)": ₦42,000 first 2 kg + ₦21,000/kg, "10–20 business days (provisional rate)". Derivation: Jumia Global US$15/kg cross-border rate; estimate from Jumia Global (10–20 days) and Temu (8–14 business days); ₦1,400/US$ (CBN official ≈ ₦1,390 on 8 Dec 2026, rounded up); Jiji publishes no international shipping, so no input from it | Completed and verified (provisional, not a courier rate) | Integration test: 6 countries quoted ₦42,000; volumetric 12 kg item ₦252,000; GB checkout stores ₦63,000 for 3 kg; per-country staff zone takes priority; second catch-all refused; runs once. Playwright: GB checkout shows ₦42,000 delivery on desktop and mobile |
| Shipping, Billing and FAQ policies updated (set 4) with the provisional rate table; existing system-published texts upgrade as a new version, staff-edited policies are kept | Completed and verified | Integration test (new version published, history kept, staff draft blocks replacement, runs once); legal review pack regenerated |
| Hero photo restoration | Blocked | The attached file is the same 1536×1024 brand moodboard already used (identical file), not a separate original photo. The hero stays cropped from the moodboard |

## Step 18 (PR #12): new hero photo, Coolify checklist, PR #11 audit

| Area | Status | Evidence / notes |
| --- | --- | --- |
| Homepage hero uses the photo supplied on 9 December 2026 (678×327, served as a 2× Lanczos upscale) as a full-width background: whole photo always visible (never cropped); below 1280 px a full-width band fading into the indigo text area; from 1280 px it fills the hero's full height, bleeds to the right edge and blends into the indigo behind the headline and buttons | Completed and verified | Playwright at 2560, 1920, 1536, 1440, 1366, 1280, 1024, 768 px, iPhone 13 and iPhone SE: photo box ratio 2.073 = image ratio (not cropped), photo touches the top and bottom of the hero from 1280 px, no overflow, no page errors. The photo has no empty area, so text cannot sit on top of it without covering the cook, pot or flowers; the text sits on the indigo blend instead. Source resolution is low (678 px wide), so it is softer on large screens |
| Coolify requirements documented (docs/COOLIFY.md) | Completed | Not deployed: no Coolify access from this environment |
| PR #11 audit (MPGS test-only, provisional rates, policies) | Completed and verified | Already merged as 3b40915 before this request. Re-checked on main: only TEST merchant IDs accepted, live refused (unit tests); full integration suite passes (see below) |

## Step 19: Admin sidebar sections and new admin pages

Sidebar sections (in order): **Main** (Dashboard, Notifications, Orders, Products, Categories, Stock, Customers, Reviews), **Money** (Payments, Reports, Currency), **Team & Access** (Staff, Access Control, Activity), **System** (System Health, Emails, API & Integrations, Settings), **More** (Shipping, Suppliers, Policies, Cookie consent). Existing routes are reused: Stock = `/inventory`, Staff = `/users`, Activity = `/audit` (page headings renamed to match). No item appears twice, and every existing page, permission and integration is unchanged.

| Area | Status | Evidence / notes |
| --- | --- | --- |
| Sidebar regrouped; items still filtered per role on the server | Completed and verified | Integration test: section order, every requested label present, no duplicate links, Product Manager sees no Money / Team & Access / System. Playwright: desktop 1440 px and iPhone 13 drawer |
| New permissions `reports:view` and `payments:view` (Super Admin, Admin, Finance Manager, Order Manager; not Product Manager or Support Staff) | Completed and verified | Unit tests. Granting Order Manager these is a default and can be changed in `apps/admin/src/lib/auth/permissions.ts` |
| Reports (`/reports`): orders and value placed and paid per currency (never converted), by Lagos day, status, payment status, category, delivery state or country, top products; date range up to 366 days; CSV download (`/admin/api/reports/export`) with no names, emails, phones or street addresses, formula-injection safe | Completed and verified | Integration test: figures equal direct database counts; invalid or reversed dates fall back; CSV contains the fixture order and none of its contact details; 403 for roles without `reports:view`, 401 signed out |
| Payments (`/payments`): every MPGS payment attempt (reference, amount, status, gateway result, verified time) with status filters and the gateway status | Completed and verified | Integration test with a fixture FAILED attempt. Read-only: refunds stay in the bank's MPGS portal |
| Access Control (`/access-control`): the role × permission table rendered from the same code the server enforces, with active staff per role | Completed and verified | Integration test. Roles cannot be edited (fixed in this release); staff change roles on Staff |
| Notifications (`/notifications`): live list of work needing attention (orders to dispatch, unpaid > 24 h, failed payments in 7 days, out-of-stock and low-stock products, reviews to moderate, Active products without images, unpublished policies), each shown only to roles that can act on it | Completed and verified | Integration test (Finance Manager sees failed payments; Product Manager does not). In-portal only: no email, SMS or push is sent |
| System Health (`/system-health`, Super Admin): database response time, migrations applied or failed, upload storage, product image files, MPGS configuration, storefront connection check, server runtime | Completed and verified | Integration test (database and migrations OK). Playwright screenshot |
| Emails (`/emails`, Super Admin): no email provider is configured. Lists each message the platform would send, how many such events happened in 30 days, and what happens instead | Completed and verified (status page) | Sending email is **not implemented**: needs an approved provider and credentials |
| API & Integrations (`/integrations`, Super Admin): MPGS, MPGS notifications, test-dispatch switch, exchange-rate provider, couriers, suppliers, email, storefront health endpoint, Admin API; real status, no secrets | Completed and verified | Integration test checks no credentials appear |
| Coolify deployment | Blocked | No Coolify URL or API token is available to this environment (see docs/COOLIFY.md) |

## Step 20: CJdropshipping supplier integration (10% markup)

Management instruction: connect the existing CJdropshipping API key and price products at a 10% markup. Built against CJ's API 2.0 documentation (developers.cjdropshipping.com, read on 9 December 2026): `POST /authentication/getAccessToken` with `apiKey` (access token valid 180 days, sent as `CJ-Access-Token`), `GET /product/listV2`, `GET /product/query`. Prices from CJ are in US dollars; CJ allows 1 request per second.

| Area | Status | Evidence / notes |
| --- | --- | --- |
| Admin → More → **CJdropshipping** (`/cj`, Product Manager and above): search the CJ catalogue with our naira price beside CJ's price; product page lists variants with CJ price, our price, CJ stock and weight | Implemented and verified against a local mock of the CJ API | Integration test: token requested once with the key and reused, CJ-Access-Token header sent, Support Staff refused (page and API). Playwright: search, variant page, import, desktop and iPhone 13 |
| **Pricing**: selling price = CJ variant price (US$) × (1 + markup) × the shop's current USD rate (Currency page), rounded up to the whole naira, so the margin is never below the markup. Markup is a store setting, **10% by default**; only pricing staff (Finance Manager, Admin, Super Admin) can change it. No USD rate → import refused with an explanation | Completed and verified | Unit tests (e.g. US$10 at ₦1,500 → ₦16,500; never below cost + markup). Integration test: imported price equals the formula |
| **Import** of one variant → **published (Active)** product (changed from Draft in Step 21 on management instruction): name, plain-text description (HTML and scripts removed), CJ SKU, price, CJ stock (all warehouses), weight and size (for delivery fees), HS code, supplier "CJdropshipping"; up to 6 images **copied into the shop's own storage** (https only, private-network addresses refused, upload size limit); audit entry with cost, markup and rate; duplicate imports refused | Completed and verified (mock) | Integration test |
| **Update prices and stock** (40 products per run, oldest first): re-reads each imported variant from CJ, reprices with the current markup and USD rate, sets stock (stock movement recorded), audits price changes | Completed and verified (mock) | Integration test (price and stock change, movement −40) |
| API & Integrations page shows CJ connection status; the key is never displayed, logged or stored | Completed and verified | Integration test |
| **Real CJ account** | Not verified | Needs `CJ_API_KEY` on the Admin service in Coolify. The key was not given to this environment (and CJ takes it in the request body, which the sandbox's secret injection cannot do), so no call to the real CJ API was made |
| Sending orders to CJ, CJ freight quotes, CJ tracking | Superseded by Step 21 | Admin-approved CJ orders, freight selection and tracking sync are implemented in Step 21. Customer delivery fees still come from the shop's shipping zones |

## Step 21: Turnstile CAPTCHA, approval-gated CJ orders, image logo

Management instruction: review and merge PR #14, add Cloudflare Turnstile with server-side verification, complete the CJ integration with **admin approval before any CJ order or supplier payment**, use the approved logo image, keep customer payments (MPGS) in test mode.

| Area | Status | Evidence / notes |
| --- | --- | --- |
| **Logo**: the approved Flicker Kitchen logo (cut from the repository's brand moodboard, transparent PNG; white-wordmark variant for dark backgrounds) replaces the text logo in the Storefront header/footer and the Admin sidebar and sign-in page | Completed and verified | Playwright: image loads (800 px natural width) in both apps |
| **Turnstile** (`packages/db/src/turnstile.ts`): admin sign-in; Storefront sign-in, registration, password reset, checkout, review and order tracking. The widget token is verified with Cloudflare Siteverify **on the server before any other work**; missing, invalid or unverifiable tokens are refused (fails closed, 400/503). Off until both keys are set. Site key served at runtime (`/api/security/turnstile`, `/admin/api/auth/turnstile`), secret never sent to browsers | Completed and verified with Cloudflare's published test keys against a local Siteverify mock | Unit tests (key rules, token source, fail-closed). Integration test: every protected form refuses no token and a forged token; valid token accepted; secret absent from responses. All other integration tests now send the test token. The real Cloudflare endpoint was not called from this environment |
| **CJ imports publish** products (Active) | Completed and verified (mock) | Integration test: status Active, visible on the Storefront product page |
| **Approval queue**: paid orders containing CJ products wait on `/admin/cj` and on the order page ("Awaiting admin approval: not sent to CJ") and raise a notification. Nothing calls CJ's order API except the approve/retry actions | Completed and verified (mock) | Integration test: zero CJ order calls before approval; unpaid order refused; Order/Finance/Product Manager and Support Staff get 403 |
| New permission `supplierOrders:approve` (Super Admin, Admin) | Completed and verified | Unit and integration tests |
| **Approve** → one CJ order (`createOrderV2`, `payType 3` create-only) with the **customer's own name, address, phone and email** (`CJ_SHIP_TO=customer`), warehouse country and shipping method from the CJ settings (cheapest CJ freight quote if none set); a parcel is created in the order's shipments | Completed and verified (mock) | Integration test checks every address field sent, the variant id and quantity, cheapest method chosen, parcel created |
| **Duplicates impossible**: unique (order, supplier) record created under a row lock; sends claim the record with a conditional update; fixed order number per record (CJ refuses repeats); a retry first asks CJ whether the order already exists | Completed and verified (mock) | Integration test: two simultaneous approvals → one 200, one 409, one CJ order; re-approval 409; lost response then retry adopts the existing CJ order (no second create) |
| **Rejection** (reason required) → never sent; cannot be approved afterwards | Completed and verified (mock) | Integration test |
| **Failures** recorded (status Failed, error, attempts, order note, audit); retry from the order page | Completed and verified (mock) | Integration test |
| **Modes**: `CJ_ORDER_MODE=sandbox` (default) → CJ sandbox orders, supplier payment simulated by CJ. `live` → real CJ orders, refused for test-mode customer payments. Real supplier payments only with `CJ_SUPPLIER_PAYMENTS=true` | Completed and verified (unit tests for the rules; sandbox path in integration) | Live mode was **not** exercised against CJ |
| **Status and tracking sync** (order page button and "Update CJ order statuses" on `/cj`): CJ status → supplier order; shipped/delivered and tracking number → parcel → order Shipped/Delivered with customer-visible history; CJ/supplier names never shown to customers; test-paid orders are updated for staff only | Completed and verified (mock) | Integration test, including the Storefront tracking API showing the tracking number |
| **Audit trail**: approve, reject, submit, failure, supplier payment, payment failure, sync changes | Completed and verified (mock) | Integration tests read the audit log |
| Customer notifications | Partially implemented | Customers see each step on their order/tracking page. **No email is sent** (no email provider approved) |
| Real CJ API (connectivity, imports, stock, sandbox orders) | **Not verified** | `CJ_API_KEY` is not available to this environment; every CJ test ran against a local mock built from CJ's documentation |
| Coolify environment variables and deployment | **Blocked** | No Coolify URL or API token is available to this environment |

## Step 22: placeholder tiles, photography brief, scheduled automation

| Area | Status | Evidence / notes |
| --- | --- | --- |
| Branded **"Photo coming soon" tiles**: one text-free 1600 × 1600 tile per category (`public/placeholders/*.webp`). Shown only where a product or category has no photo, always labelled, never stored as a product image | Completed and verified | Unit test (category mapping, files present in both apps); integration suite |
| **Photography brief** for the 200-product file: `docs/PRODUCT_PHOTOGRAPHY_BRIEF.md` + `docs/product-photography-shot-list.xlsx` (5 shots per product, backgrounds, lighting, export specs). Describes how to shoot, never what a product looks like: the file gives no colours, materials or finishes | Completed | Generated from the supplied spreadsheet |
| **Supplier management** (create, edit, switch off, delete when unused; dispatch locations) | Already existed (Step 13), unchanged | Integration test in `shipping.test.ts` |
| **Scheduled automation** `POST /admin/api/automation/run` (Bearer `AUTOMATION_SECRET`, constant-time check, one run at a time): CJ price/stock sync and CJ order status/tracking sync; last result on API & Integrations. Never approves, submits or pays supplier orders | Completed and verified (mock CJ) | Integration test: wrong/missing secret 401; stock and tracking updated; no CJ order created; unapproved order still waiting; secret not shown |
| Email delivery | Implemented in Step 23 (SMTP) | Real provider credentials still needed |
| Nigerian courier APIs | **Blocked** | Needs the chosen courier(s), their API documentation and credentials (none supplied). Couriers, rates and tracking numbers are maintained by staff |
| Coolify variables and deployment | **Blocked** | No Coolify URL or API token in this environment |

## Step 23: SMTP email delivery (qch.fyi)

| Area | Status | Evidence / notes |
| --- | --- | --- |
| SMTP client `packages/db/src/smtp.ts` (Node `net`/`tls`, no new dependency): implicit TLS or mandatory STARTTLS, verified certificates, AUTH PLAIN/LOGIN, header-injection guard, RFC 2047 subjects, multipart text + HTML | Completed and verified (local TLS servers) | Unit tests: STARTTLS before AUTH, implicit TLS, untrusted certificate refused, rejected login, no password in errors, config validation |
| Outbox `EmailMessage` (migration `20261214000000_email_outbox`): de-duplication key, status QUEUED/SENDING/SENT/FAILED/SKIPPED, up to 5 attempts, retried by the scheduled automation | Completed and verified | Integration: one confirmation and one receipt per order even when the return page is reloaded |
| Sender identity `"Flicker Kitchen" <SMTP_FROM_EMAIL>`, `Reply-To: SMTP_REPLY_TO`, Message-ID on the sender's domain | Completed and verified (mock SMTP) | Every email asserted: envelope `orders@qch.fyi`, From, Reply-To, no SMTP login or password in any message |
| Order confirmation (guest private link), payment receipt (test payments marked "TEST: no money taken"), shipped/delivered updates (parcels and order status, CJ tracking sync included) | Completed and verified (mock SMTP, mock MPGS) | `email.test.ts` |
| Self-service **Forgot password** (Turnstile, rate-limited, identical answer for unknown emails, link valid 24 h and single-use); Admin "Email link to customer" (link never shown to staff or logged) | Completed and verified | `email.test.ts`; the old support-only path stays when SMTP is off |
| Staff alerts to `ADMIN_NOTIFICATION_EMAIL`: new order, payment received (with CJ approval reminder), CJ submission failed | Completed and verified for new order and payment (mock); CJ failure path implemented | |
| Admin → Emails: SMTP status without secrets, 30-day counts, recent log, "Send test email" (Super Admin); API & Integrations entry | Completed and verified | `email.test.ts` |
| Real delivery through the `qch.fyi` provider | **Blocked** | SMTP host, port, security mode, login and password not supplied; SPF/DKIM/DMARC for qch.fyi must be set by the domain owner |
| Customer payments | Unchanged: MPGS **test mode only** | |

## Step 24: icon-only logo, hosting references

Management instruction (10 December 2026): use only the existing Flicker Kitchen icon, no logo wording; use Coolify only; keep MPGS in test mode and CJ orders behind admin approval.

| Area | Status | Evidence / notes |
| --- | --- | --- |
| **Logo**: Storefront header and footer, Admin sidebar (desktop and mobile drawer) and Admin sign-in now show only the existing orange flame "F" icon (same artwork, #FF7A00, unchanged proportions, the one already used for the favicon). The FLICKER wordmark, "KITCHEN SYNERGY LTD", the "ADMIN PORTAL" subtitle and the footer tagline beside the logo are removed. Screen readers hear "Flicker Kitchen" | Completed and verified | Playwright screenshots (store header, admin sign-in); typecheck; full test suites |
| **Emails** use a 192 px PNG of the same icon (`/brand/flicker-icon.png`) instead of the wordmark image. The old wordmark files stay on disk so emails already sent still display | Completed and verified | `email.test.ts` asserts the icon |
| **DigitalOcean**: the repository has no DigitalOcean deployment configuration, package or variable. The only mentions were SMTP help text explaining blocked mail ports; reworded to "cloud servers". The Coolify server itself runs on a DigitalOcean machine (165.232.42.99), which is why outbound 465 is blocked | Completed | `grep -ri digitalocean` returns nothing |
| PR #18 (live MPGS merchants) | Not merged on purpose | Management instruction: keep MPGS in test mode |
| **CJ Search button disabled**: the button is switched off only when the Admin service has no `CJ_API_KEY`. The page now says so beside the button, names any similar variables found on the service (names only, never values), ignores quotes around the key, and adds **Test CJ connection** (one real catalogue request, shows CJ's own answer) and **Browse all**. Search requests category names (`features=enable_category`) | Implemented and verified (mock CJ in tests) | Integration test (113 of 113). A real CJ search needs the live Admin with the key: not yet run |
| **Turnstile live check (10 Dec 15:35 UTC)**: both live services return `siteKey: null`, so Turnstile is **off** on the Storefront and the Admin; every protected form accepts requests without a token. Cause is configuration: `TURNSTILE_SITE_KEY` and/or `TURNSTILE_SECRET_KEY` are not visible to either running app (likely saved under another name, as Coolify shared variables that are not referenced in each app, or without a redeploy) | Blocked: Coolify variables | Probed with no token and a forged token on admin sign-in, store sign-in, register, forgot, reset, checkout, track, review |
| **Turnstile check** in Admin → API & Integrations (Super Admin): Admin variables set/missing (never values), similar variable names, whether Cloudflare accepts the Admin secret (Siteverify with a dummy token: `invalid-input-secret` vs `invalid-input-response`), Storefront on/off and a forged-token test against the shop's tracking form, site keys compared. A wrong secret now fails closed as "unavailable" (503) and is logged without the key, instead of looking like a visitor's failed check. Quotes around keys are ignored | Implemented and verified (mock Siteverify) | Unit tests 75 of 75; integration 114 of 114 |
| **Real CJ API test (10 Dec, the owner's CJ key, from the development environment; key not stored)**: token, product search (`listV2`), product details with 15–39 variants, images, weight and prices, and CJ freight quotes all answered by the real CJ API. Prices come back as ranges ("1.76 -- 141.71"), now shown as "US$1.76–141.71" and "from ₦…" | Completed and verified (real CJ) | Search "frying pan": 31 results; "knife set" variant US$28 stock 31,158; freight CN→NG: 4 methods for a silicone utensil set (cheapest CJPacket Liquid Line US$40.96, 20–60 days), none for a knife set |
| **Defect 13: imported CJ products had stock 0.** CJ only returns per-warehouse stock when `features=enable_inventory` is sent; without it every variant read 0, so imports and the stock sync marked products out of stock. Fixed (and falls back to `inventoryNum`) | Fixed and verified (real CJ + integration test) | Same variant: stock 0 before, 31,158 after |
| **CJ shipping to Nigeria** shown on each CJ product page before import: CJ's own freight methods, US$ and ≈ ₦, delivery days; a warning when CJ cannot ship the product to Nigeria | Completed and verified | Real API (above) and integration test |
| Not run against the real CJ account: creating, paying or syncing an order (needs a paid test order and admin approval; never automatic) | Not verified | Approval flow verified with the mock only |
| **CJ items charged CJ freight** (management decision, 10 Dec 2026): for CJ products the delivery fee is CJ's own freight to the customer's country (the method set in CJ Dispatch settings, else the cheapest), converted at the shop's USD rate and rounded up; other items keep the zone fee; mixed carts pay both. Estimate shows CJ's delivery days. Express is not offered for carts with CJ items. No CJ quote (CJ unreachable, no route, no USD rate) → "to be confirmed" by staff, never guessed. The Storefront asks the Admin service (`POST /admin/api/public/cj-freight`, rate-limited, 6-hour cache) so only the Admin holds the CJ key; checkout fetches the quote before its database transaction and stores the fee on the order. Customers never see CJ or method names | Implemented and verified (mock CJ) | Integration test: quote ₦ = ceil(US$5.25 × rate), cached (one CJ call), checkout stores the same fee and total. Real CJ freight to NG checked separately (US$40.96 cheapest for a utensil set) |
| ~~Automatic supplier ordering~~ **removed** (owner instruction, 16 Dec 2026: "when a customer orders something and payment is made, the admin will approve before payment goes to the reseller to make an order"). This replaces the 10 Dec instruction. There is no timer, scheduled step or setting that sends or pays a CJ order: every paid order with CJ items waits on the CJ page and the order page until a Super Admin/Admin approves it. `autoOrder: true` is refused (400) and an old stored value is ignored. CJ balance payment rules unchanged (simulated in sandbox; real only with `CJ_ORDER_MODE=live` **and** `CJ_SUPPLIER_PAYMENTS=true`, and only after approval) | Completed and verified (mock CJ) | Integration test: switching on refused; with an old stored "on" value, a scheduled run sends nothing and the paid order waits; after an admin approves, it is sent once |

Tests on this step: `npm run typecheck` passed; `npm run test:unit` 73 of 73 passed; `npm run test:integration` 112 of 112 passed (fresh PostgreSQL 16 database).

## Step 25: API & Integrations credential management

| Area | Status | Evidence / notes |
| --- | --- | --- |
| **Admin → API & Integrations** (Super Admin and Admin, permission `integrations:manage`, enforced on every API route and the page): “Add a Credential”, one card per integration (CJdropshipping API 2.0, Resend SMTP, other SMTP server, Cloudflare Turnstile, MPGS) with environment in use, field sources (saved here / Coolify variable / missing), status and Test connection; table of saved credentials with service, category, type, environment, status, masked key, Edit / Replace / Delete | Completed and verified | `credentials.test.ts`; other roles get 403 / forbidden page |
| Form: integration or other service (couriers, analytics…), category (Payment, Shipping, Supplier, Email, Security, Analytics, Other), type (API Key, Secret Key, Username, Password, SMTP, Webhook), credential name, value, environment (Test / Production), description | Completed and verified | |
| **Encryption**: AES-256-GCM, random IV, provider/environment/name as authenticated data, key only in `CREDENTIALS_ENCRYPTION_KEY` (Coolify, both services); previous key accepted during rotation. Table `IntegrationCredential` (migration `20261215000000_integration_credentials`, additive only) stores ciphertext, IV, tag, key id and the last characters | Completed and verified | Unit tests: round trip, no plaintext in ciphertext, moved/altered values refused, wrong key refused without revealing the value, rotation |
| **No plaintext exposure**: no API, page, audit entry, error or log contains a saved value; values are cleared from the browser form after sending; only `••••••••` + last 4 (long values) / 2 (medium) / none (short) is shown; saved values can never be retrieved | Completed and verified | Integration test checks create/list/test responses, the page HTML, the audit log and the database row |
| **Audit**: create, edit, replace (rotation), delete, environment change and connection tests are logged without values | Completed and verified | |
| **Used by the real integrations**: both servers load saved credentials into server memory at start-up and every 30 s (and the Admin immediately after a change); they override the matching Coolify variables (CJ_API_KEY, SMTP_* for Resend/SMTP, TURNSTILE_*, MPGS_* test). CJ access tokens are renewed when the key is rotated. Storefront code never receives them in the browser | Completed and verified | Integration test: a Turnstile secret saved in the Admin is used by the Storefront within the refresh interval; deleting it restores the Coolify variable |
| **Status**: Configured (saved, not tested since the last change), Connected / Failed (last Test connection for the current value), Inactive (switched off, or saved for the environment not in use), Missing credentials per integration. Saving never marks an integration connected; replacing a value clears its test result | Completed and verified | |
| **Test connection** (real provider requests): CJ token exchange; Cloudflare Siteverify secret check; MPGS authenticated lookup of a non-existent order (401 = refused); Resend / SMTP connect + TLS + login, no email sent. Other services (couriers) are stored for their future integrations and report that no automatic test exists | Completed and verified against local stand-ins | Real providers not contacted from this environment |
| **MPGS** stays test-only: production MPGS credentials can be stored but are marked Inactive, never loaded and never tested; switching MPGS to Production is refused | Completed and verified | |
| Duplicate records (same provider, environment and name) are refused with a pointer to Replace | Completed and verified | |
| Deployment and `CREDENTIALS_ENCRYPTION_KEY` in Coolify | **Blocked** | No Coolify access from this environment |

### Step 26: Expanded API & Integrations settings

| Item | Status | Evidence / notes |
|---|---|---|
| **SMTP email card**: SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_FROM_NAME, SMTP_FROM_EMAIL, SMTP_REPLY_TO added next to the existing SMTP_USER / SMTP_PASSWORD (no duplicates). Each field is checked (host name, port 1–65535, true/false, email addresses, safe sender name). The settings are stored encrypted like every credential; non-secret settings are also shown in full, and the user name and password stay masked. Editable in place (“Change”) | Completed and verified | `integration-settings.test.ts`, unit tests |
| SMTP settings used by **both apps** for real delivery: Admin “Send test email” and the Storefront password-reset email go out with the saved server, login, sender name/address and reply-to | Completed and verified against the local SMTP server stand-in | Mail captured by `scripts/smtp-mock.mjs` |
| **Resend SMTP** via the SMTP card (smtp.resend.com, 465/TLS, user resend, password = API key); **Resend (API key)** card kept as the alternative (supplies password + documented SMTP settings, takes precedence; fields it supplies show “Set by Resend (API key)”) | Completed and verified (smtp.resend.com redirected to the stand-in in tests) | Real Resend not contacted from this environment. There is no Resend HTTP API transport in the codebase; “Resend API” means the API-key-as-SMTP-password card |
| **Turnstile** site key (shown in full) and secret key (masked); **Switch off / on** without deleting keys; both apps follow (Admin at once, Storefront within the refresh interval). Verified forms: Admin sign-in; Storefront sign-in, registration, password reset (request and new password), checkout, reviews, order tracking | Completed and verified | Audited as `integration.switch` |
| **CJdropshipping** switch: off stops every CJ call (import, sync, orders); imported products stay | Completed and verified | |
| **Resellers / suppliers** on the page: add, edit, enable/disable using the existing supplier forms; API credentials can be attached to a specific supplier (encrypted, linked to the supplier record) | Completed and verified | The full API integration (catalogue, inventory, orders, tracking) exists for **CJdropshipping only**. Other suppliers: **Not implemented** (their credentials are stored for future integrations) |
| **Couriers and shipping rates**: add, edit, enable/disable using the existing courier forms; tracking link template; zone/rate summary linked to Shipping (where methods, zones and weight-band rates are configured); per-courier API credentials | Completed and verified | **No courier rate or tracking API is connected** (Not implemented): no courier provider has been chosen and capabilities are not invented |
| **MPGS**: unchanged; test gateway only, live merchant profiles refused, real card payments disabled | Completed and verified (existing tests) | |
| **Exchange rates**: status (automatic/manual, last success/error) shown on API & Integrations for Admin and Super Admin; settings stay on Currency | Completed and verified | |
| Deployment | Not deployed | Waiting for approval; needs CREDENTIALS_ENCRYPTION_KEY on both Coolify services (Step 25) |

### Step 27: “Save credential” button disabled (fix)

| Item | Status | Evidence / notes |
|---|---|---|
| Cause: the button was disabled whenever the Admin server could not load `CREDENTIALS_ENCRYPTION_KEY` (missing, or set in a format other than 64 hex / 32-byte base64, e.g. a passphrase or `openssl rand -hex 16`). No form field or validation rule disabled it; the message always said “not set”, even for a rejected format | Fixed | |
| Button now disabled only while a request runs; the exact key problem is shown in the form and the server refuses with the same reason (nothing saved, typed secret cleared) | Completed and verified | Browser check with no key |
| Any key of at least 32 characters accepted (HKDF-SHA256 derivation); existing hex/base64 keys unchanged | Completed and verified | Unit tests |
| Storefront key check: `/api/health` reports the one-way key id; the page warns when the Storefront has no key or a different one | Completed and verified | Browser check with mismatched keys; `credentials-ui.test.ts` |
| Required vs optional: description optional (empty saves as none); for catalogue integrations only the value is required; for other services the service name, credential name and value; empty values are reported next to the field | Completed and verified | `credentials-ui.test.ts`: add, save, edit, replace and change in a real browser |
| Existing test `cj.test.ts` dated a rate “now + 1 hour”, which fails between 23:00 and 24:00 UTC (future dates are refused); now uses today's UTC date | Fixed | |

### Step 28: Turnstile keys in the Cloudflare Turnstile card

| Item | Status | Evidence / notes |
|---|---|---|
| `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` set and replaced directly in the existing Cloudflare Turnstile card (Set / Replace / Change on each row; no new form). The same in-place controls appear on the other integration cards. Saved through the existing encrypted credential API for the environment the card uses | Completed and verified | `credentials-ui.test.ts` (browser) |
| Site key: text field, shown in full (public). Secret key: password field, never prefilled, cleared after sending, shown as `••••••••` + last 4. Both stored encrypted. Format check (letters, digits, `- _ .`, 10–200 characters) | Completed and verified | |
| Connection: Test connection on the card checks the saved secret with Siteverify; Admin sign-in uses the saved site key at once, Storefront forms within the refresh interval; rotating the secret from the card takes effect and a wrong secret is reported | Completed and verified against the Siteverify stand-in | Real Cloudflare not contacted from this environment |

### Step 29: CJdropshipping kitchen utensils, reviewed before publishing

The shop sources only kitchen utensils from CJdropshipping, and an admin approves each product before it appears on the Storefront.

| Item | Status | Evidence / notes |
|---|---|---|
| Kitchen-utensil categories: suggested from CJ's live category tree (`GET /product/getCategory`): utensil, tool, gadget, cookware, bakeware and knife categories in the kitchen area; appliances, storage, drinkware and bar excluded. No category IDs are hard-coded. Product managers can change the selection on **Kitchen review (CJ)**; the server only accepts kitchen categories from CJ's current tree | Completed and verified (mock CJ API) | `tests/unit/cj-kitchen.test.ts`, `cj.test.ts` |
| **Find kitchen utensils**: lists each chosen category (`GET /product/listV2`, `categoryId`, 100 per page, page cursor per category) and adds new products as *Waiting for review*. Items whose CJ category is not chosen are dropped. Nothing is published, and rejected and approved products keep their status | Completed and verified (mock CJ API) | Audit `cj.kitchen.refresh` |
| Review page `/admin/cj/review` (permission `products:manage`): Waiting / Published / Rejected tabs with counts, search, CJ category filter, images, CJ price and shop price (cost + 10%, in naira), per-item and bulk Approve and Reject (optional reason), Move back to review | Completed and verified | Browser test in `cj.test.ts` (Playwright) |
| Approve = import from CJ (up to 10 variants, as with manual import: images copied, stock, weight, price) and publish as Active; the product's CJ category is checked again first. Rejected and waiting products are not products at all, so the Storefront cannot show them | Completed and verified (mock CJ API) | Audits `cj.review.approve`, `cj.review.reject`, `cj.review.reopen` |
| The CJ catalogue search (`/admin/cj`) now searches only within the chosen kitchen categories, and the manual import API refuses products outside them (409). The CJ product page warns when a product is not a kitchen utensil | Completed and verified (mock CJ API) | |
| Scheduled automation: new step **CJ kitchen utensils** finds new kitchen utensils (1 page per category per run) for review. **It never approves or publishes** (CLAUDE.md §9) | Completed and verified (mock CJ API) | |
| Database: `CjCandidate` table and `CjCandidateStatus` enum (migration `20261216000000_cj_kitchen_review`, additive only) | Completed and verified | Applied to fresh test databases |
| Against the real CJ API | Blocked | Needs `CJ_API_KEY` set by DevOps in Coolify (or in API & Integrations). Then open **Kitchen review (CJ)**, check the suggested categories, and press **Find kitchen utensils** |

### Step 30: Cloudflare Turnstile failure on the live sign-in page

| Item | Status | Evidence / notes |
|---|---|---|
| Inspected: widget script loading (`api.js?render=explicit`, loaded once), container and callbacks, site-key endpoints (`/api/security/turnstile`, `/admin/api/auth/turnstile`), server Siteverify (secret only on the server, fails closed, 10 s timeout), environment handling, response headers. No CSP and no `Permissions-Policy` restrict Turnstile; `X-Frame-Options: DENY` only stops our own pages being framed and does not affect Cloudflare's iframe | Completed | Real browser (Chromium) against the real `challenges.cloudflare.com` and real Siteverify |
| **Defect found:** Admin sent `Referrer-Policy: same-origin` on every page, so Cloudflare's challenge iframe on the sign-in page was requested with **no Referer**. The iframe URL carries no hostname, so this is the only place in the iframe request that can tell Cloudflare which site embeds the widget (Storefront pages sent `Referer: <origin>/`). A site key limited to the shop's hostnames could not be authorised on the Admin sign-in page. Cloudflare does not document this; not confirmed against the real site key, which is only in Coolify | Fixed; verified in the browser | The sign-in page now sends `strict-origin-when-cross-origin`: the origin only, never the path or query, nothing over a downgrade to http. Every other Admin page keeps `same-origin`. Regression test in `turnstile.test.ts` |
| The widget hid Cloudflare's error code. It now shows the code with a plain explanation (invalid or disabled key, hostname not allowed, iframe blocked, clock or timeout), returns `true` from `error-callback` as Cloudflare recommends, and keeps the form blocked until a valid token exists | Completed and verified | Real widget: Cloudflare's always-fail test key showed error 600010; an invalid key showed error 400020; Admin and Storefront, no page errors |
| Server log: a token refused by Siteverify is logged with Cloudflare's error codes (never the token or secret) | Completed and verified | Real Siteverify with Cloudflare's always-fail test secret: `[turnstile] Siteverify refused a token: invalid-input-response.` |
| Full sign-in with the real widget and real Siteverify (Cloudflare's official always-pass **test** key; your real keys are only in Coolify) | Completed and verified | Token issued, login API 200 |
| Live site | Not verified | Needs a redeploy. If the widget still fails, it now shows the Cloudflare error code: 110200 means add the site's hostname under Cloudflare → Turnstile → Hostname management; 110100/400020 means a wrong `TURNSTILE_SITE_KEY` |

### Step 31: footer policy links and category navigation

| Item | Status | Evidence / notes |
|---|---|---|
| Footer: the 11 policy links (same pages as before: terms, privacy, cookies, billing, shipping, returns, order processing, cancellation, warranty, complaints, acceptable use) moved from their own column to the bottom bar, to the right of the copyright on desktop, centred and wrapped on tablets, two neat columns on phones. Other footer columns, colours and links unchanged (FAQs and "All policies" stay in their columns) | Completed and verified | Playwright at 1440, 768 and 390 px; every link opened its published policy page (200) |
| Header category row redesigned (`CategoryNav`): no visible scrollbar (swipe, trackpad, keyboard or arrow buttons), faded edges and arrow buttons only when more is hidden, 13 px medium type with more spacing, hover underline that grows from the centre, current page marked in bold with an orange underline (`aria-current`), and scrolled into view. Long names stop at 15 rem with an ellipsis and the full name on hover. Shows **every** active category (it used to show only the first 8); also shown on phones now as a swipeable row. "Shop all", "New arrivals" and "Deals" kept | Completed and verified | Playwright: scrollbar hidden, overflow faded, 63-character name truncated with title, active item visible, no page errors |
| The homepage "Shop by category" strip no longer shows a scrollbar on phones | Completed | Shared `scrollbar-none` utility |

### Step 32: Shop by Category grid, worldwide shipping strip, footer columns, About us

| Item | Status | Evidence / notes |
|---|---|---|
| Header category row (`CategoryNav`, Step 31) removed. The homepage "Shop by Category" section is now a responsive image grid of **every** active category (it used to show 8), each card with image (or branded placeholder), name (2 lines, full name on hover), item count and arrow; 2 columns on phones, 3 on small tablets, 4 on tablets, 6 on desktop; hover lift, reduced-motion respected. Categories remain in the mobile menu and the shop filter chips | Completed and verified | Playwright at 1440, 768 and iPhone 13: 11 categories in 6/4/2 columns, no sideways scroll, no page errors |
| Top bar "Delivery across Nigeria · fee shown…" replaced by a branded strip: Worldwide Shipping, Secure Order Handling, Delivery Tracking (links to `/track`), orange icons on indigo; stacked on phones, inline from tablet; phone number kept on desktop | Completed and verified | Playwright screenshots; integration test |
| Footer bottom bar: About us + the 11 policy links in neat columns (2 phone, 3 tablet, 4 desktop) beside the copyright on desktop, copyright below on smaller screens | Completed and verified | Every link returns 200 (integration test) |
| New `/about` page (facts taken from existing site copy only), added to the sitemap | Completed and verified | 200, integration test |
| Rejecting optional cookies now just closes the banner; the "Only strictly necessary cookies will be used" confirmation is no longer shown. Consent is still recorded | Completed and verified | Playwright: no toast after reject at all three sizes |
| Homepage trust card "Delivery across Nigeria" replaced by "Worldwide shipping: Across Nigeria and abroad. Fee shown at checkout or confirmed before you pay" (globe icon). Other three cards unchanged | Completed and verified | Integration 138 of 138 passed (`fk_test_c21`, Storefront rebuilt); Playwright desktop and iPhone 13, no overflow, no page errors |

### Step 33: product variants (options), and grouping related listings with admin approval

| Item | Status | Evidence / notes |
|---|---|---|
| Database: `ProductVariant` (options, own SKU, supplier SKU, CJ vid, price, compare-at, stock, weight, size, photo, shown/hidden), `Product.optionNames`, `supplierProductId`, `mergedIntoId`; `OrderItem.variantId/variantLabel/sku`; `StockMovement.variantId`; `VariantGroupSuggestion`. Migration `20261217000000_product_variants` only adds tables and columns: no data is changed or removed | Completed and verified | Applied to fresh test databases; integration run below |
| Products without options work exactly as before (price, stock, SKU, cart, checkout, CJ orders) | Completed and verified | Existing suites pass, plus a new "plain product" test |
| Storefront: one page per product, with option buttons (colour, size, type, design, material or any other name). Price, compare-at price, stock, SKU and photo follow the chosen option. Sold-out combinations are crossed out. A `?variant=` link remembers the choice. Product cards show "From" and "Choose options". Cart, checkout and orders show the option (e.g. "Red / L"). The delivery fee uses the option's own weight, size and CJ vid | Completed and verified | Integration tests. Playwright at desktop 1280 and iPhone 13: choosing options updates price and stock; a sold-out option cannot be added; the basket shows "Cream / 1.7 L"; reloading keeps the choice; no page errors |
| Checkout prices each option from the database. It refuses a line with no option chosen, or a hidden or sold-out option, and reduces only that option's stock. Cancelling restocks the same option | Completed and verified | Integration tests |
| Admin product page, "Options and variants" section. Turning on options makes the product its first variant, keeping its SKU, CJ mapping, price, stock, weight and photo. Variants can be added, edited, hidden or removed, and options renamed. The product form marks price, stock and SKU as set per variant. The products list shows "N variants". Inventory adjusts one variant at a time. Order pages show the variant SKU and CJ SKU. Limited to product staff (`products:manage`); every change is audited | API: completed and verified. Editor screen: implemented but not verified | Integration tests cover the API and permissions. The editor screen compiles and builds but was not tested in a browser |
| Duplicate listings refused: a SKU, a CJ variant id, or a SKU from the same supplier can belong to only one listing. Another supplier may use the same code | Completed and verified | Integration tests |
| CJ import: one shop product per CJ product. Each imported CJ variant becomes an option with its own CJ SKU, vid, price (CJ cost + markup), stock, weight, size and photo. Importing another colour adds it to the same product. An earlier single listing is converted, not duplicated. Price and stock sync, and CJ supplier orders, use each option's own mapping. Admin approval before every CJ supplier order is unchanged | Completed and verified | CJ mock-API integration tests, updated for one product per CJ product |
| Variant suggestions (Products → Variant suggestions). Related listings are found automatically: same CJ product, the same CJ review, or CJ listings named "Name – option". Each scheduled automation run also scans. Nothing changes until an admin approves or rejects; the name, options, values and main listing can be edited before approving. Approving makes one product: each listing becomes an option, keeping its SKU, CJ mapping, price, stock, weight and photo. The other listings are archived and their pages redirect (308) to the matching option. Saved carts follow, and wishlists and reviews move. Rejected groups are not suggested again | API: completed and verified. Review screen: implemented but not verified | Integration tests: a scan changes nothing; approval; redirect; saved carts follow; rejection; permissions |
| Known limits: up to 3 options and 100 variants per product. A product that already has options is left out of suggestions; add variants to it directly. Grouping cannot be undone from the screen; the old listings and their records are kept, archived | Not applicable | |

## Storefront main menu, company identity in footer and legal pages (24 December 2026)

Management instruction: a main menu on top of every page; the registration number in the footer and on legal pages (not in the header); the company name beside the icon in the footer.

| Area | Status | Evidence / notes |
| --- | --- | --- |
| Desktop main menu under the logo/search row: Home, Shop, New arrivals, Deals, About us, Contact, Track order, with the current page underlined (`components/MainNav.tsx`) | Implemented but not verified | Type-checked. Not rendered in a browser in this environment |
| Phone menu drawer also lists About us and Contact | Implemented but not verified | Type-checked |
| Registration number removed from the header; shown in the footer under "FLICKER KITCHEN SYNERGY LTD" beside the icon, and in the copyright line | Implemented but not verified | Type-checked |
| Legal identity line ("issued by FLICKER KITCHEN SYNERGY LTD … RC 9414504") on `/policies` and every `/policies/[slug]` page (`components/LegalEntity.tsx`) | Implemented but not verified | Type-checked |
| Company name and RC kept in one place (`lib/company.ts`) | Completed | |

## Testing commands and results (this environment)

| Command | Result |
| --- | --- |
| `npm run typecheck` (db, storefront, admin) | passed |
| `npm run build:storefront`, `npm run build:admin` | passed |
| `npm run test:unit` | 72 tests, 72 passed (Step 23) |
| `npm run test:integration` (fresh PostgreSQL 16 database; all committed migrations; both apps built and started with `next start`; automatic rates from a local mock provider; Storefront with a separate upload folder) | 112 tests, 112 passed (Step 23, database `fk_test_p38`; CJ against a local mock API; Turnstile with Cloudflare test keys against a local Siteverify mock; SMTP against a local mock server that stores messages) |
| `npm run test:unit` + `npm run test:integration` (Step 25) | Unit 81 of 81 passed; integration 121 of 121 passed (fresh database `fk_test_c4`, both apps rebuilt). Browser check of Admin → API & Integrations (Playwright, Admin role): a CJ key added through the form is cleared from the field, never appears in the page, and shows as `••••••••` + last 4; no page errors |
| `npm run test:unit` + `npm run test:integration` (Step 26) | Unit 86 of 86 passed; integration 125 of 125 passed (fresh database `fk_test_c5`, both apps rebuilt). Browser check (Playwright, Admin): SMTP host field is a text input and shows the saved value in full, SMTP_SECURE is a drop-down, all new sections render, no page errors |
| `npm run test:unit` + `npm run test:integration` (Step 27) | Unit 88 of 88 passed; integration 129 of 129 passed (fresh database `fk_test_c8`; build from the same code). Browser: Admin with no key (button enabled, exact reason, nothing saved); Storefront with a different key (warning shown) |
| `npm run test:unit` + `npm run test:integration` (Step 28) | Unit 88 of 88 passed; integration 130 of 130 passed (fresh database `fk_test_c9`, both apps rebuilt) |
| `npm run typecheck`, both builds, `npm run test:unit` + `npm run test:integration` (Step 33) | Typecheck and builds passed; unit 96 of 96 passed; integration 148 of 148 passed (fresh database `fk_test_c26`, both apps rebuilt). Earlier runs on this step found and fixed: option values typed under “Color” not matching the stored name “Colour”, and supplier SKUs being refused across different suppliers |
| `npm run test:integration` (Step 32) | 138 of 138 passed (fresh database `fk_test_c20`, Storefront rebuilt). Two older header tests were updated for the removed category bar (now checks homepage grid and shop filters). First run `fk_test_c19` failed only those two |
| `npm run test:integration` (Step 31) | 138 of 138 passed twice in a row (fresh databases `fk_test_c17`, `fk_test_c18`), including a new header/footer test. The kitchen-review browser test timed out once (`fk_test_c16`) on a tab-navigation race in the test; it now waits for navigation to settle |
| `npm run test:unit` + `npm run test:integration` (Step 30) | Unit 90 of 90 passed; integration 137 of 137 passed (fresh database `fk_test_c14`, both apps rebuilt). Real-browser Turnstile checks against Cloudflare as listed in Step 30 |
| `npm run test:unit` + `npm run test:integration` (Step 29) | Unit 90 of 90 passed; integration 136 of 136 passed (fresh database `fk_test_c12`; apps built from this code in run `fk_test_c10`), including a Playwright run of the review page (reject, move back, cancelled and confirmed approve, product live on the Storefront, no page errors) |
| Playwright Step 9 walkthrough (admin shipping zone, manual USD/GBP/EUR rates, automatic refresh from mock, product with weight + image; home rails, tooltip, currency popover, GBP prices, product delivery check; mobile drawer, register, wishlist, basket, checkout fee and total, Pending payment, estimate on order, tracking, account history; policies index 12 links, unpublished notice) | Passed after fixing defect 7, no page errors |
| Playwright product walkthrough (create with category, price, stock, Active and 3 images; replace image 2; make image 3 main; delete one; listed in /shop; product page shows the chosen main image; guest checkout → "Pending payment"; admin orders list) | Passed, no page errors |
| Playwright currency walkthrough (admin records rate and enables USD, shop switcher, ≈ $ prices with note, checkout charges ₦, order page shows rate at order time, USD off hides switcher) | Passed, no page errors |
| Playwright consent and policy walkthrough (banner, defaults off, dismiss is not consent, wishlist consent, save, reload, footer withdraw, unpublished notice, old URL redirect, admin approval blocked by [TO CONFIRM], edit, preview, approve, publish, shop shows it, audit entry, mobile accept) | Passed, no page errors |
| Playwright checkout walkthrough (terms required, guest order, cart cleared, tracking, account required, mobile registration, signed-in order, order history, saved address, admin order page, internal note, admin cancel restocks) | Passed after fixing defect 5 |
| Playwright storefront click-through (add to cart from home, badge, View cart, quantity +/−, subtotal, product page quantity, out-of-stock, wishlist, search, category tile, remove, cart survives reload, mobile menu, info pages) | Passed after fixing two defects (below) |
| Playwright click-through (login error, login, create category/product, upload image, inventory adjust, order status, create staff, staff denied `/users`, storefront shows uploaded image, mobile menu) | Passed after fixing one defect (below) |

### Defects found and fixed during QA
1. A wrong password on the login page reloaded the page instead of showing the error. The
   client treated the login API's 401 as an expired session. Fixed in
   `apps/admin/src/components/api-client.ts`.
2. The integration script could hit a stale server already on its port. It now refuses to start
   when the ports are busy, and stops its servers on exit.
3. Storefront buttons did nothing (no cart, no product pages, dead header links). Implemented
   the cart, product pages, wishlist, search and filters, and linked every header and footer item to a real page.
4. The product page had no wishlist button, and the header badge numbers were clipped. Both fixed.
5. Checkout failed with "Recipient's full name: Required" when a customer typed their name only in
   the contact section. The recipient name now defaults to the contact name.
6. The admin order page listed the delivery address with raw field names in random order. It now
   uses readable labels in a fixed order.
7. The new mobile menu opened as a thin strip: the sticky header's `backdrop-blur` made it the
   containing block for the fixed drawer. The drawer is now rendered in a portal on `document.body`.

## Outstanding / known limitations
- **Audit log** covers policies, cookie settings, admin users, products, images, categories, shipping
  zones, exchange rates, customer password links and order status (plus stock movements and order events).
- **Policies are published but not legally reviewed**: see `docs/POLICY_REVIEW.md` and `docs/legal-review/` for the operational decisions taken and the questions for a lawyer (RC number, VAT, NDPA registration, ADR, customs).
- **Login rate limiter is in-memory** (per process, resets on restart). A database- or
  Redis-backed limiter would need approval (a new table or service).
- **Admin user deletion** is not offered on purpose: users are deactivated, which keeps the history.
- **Delivery fees** use the approved zones and bands; products without a weight are still "to be confirmed" (listed on the Shipping page). International deliveries use the provisional rate (₦42,000 first 2 kg + ₦21,000/kg), which is not a courier contract rate; replace it with verified courier rates when available.
- **Emails** are implemented over SMTP (Step 23) but nothing is sent in production until the `SMTP_*` variables for the qch.fyi mailbox are set in Coolify.
- **Category images** are entered as a URL; there is no category image upload yet.
- **`npm audit`** reports advisories in transitive dependencies of `prisma@6` and `next@15`. The
  only fixes are major upgrades (`prisma@7`, `next@16`) → **requires approval**.
- Unit tests use the glob form of `node --test`, which needs **Node 22+** (the apps themselves run on Node >= 20.9).
- **Not deployed**; Dockerfiles, Coolify services, the `/admin` proxy rule and the upload volume are waiting on DevOps.

## Requires management approval
- **MPGS test merchant profile** from the acquiring bank (`MPGS_MERCHANT_ID=TEST…`, `MPGS_API_PASSWORD`, and the bank's gateway URL if not the default) to confirm the integration against the real MPGS test gateway, then approval and a live merchant profile for **live** payments. Until live payments are approved, no order can be dispatched in production.
- Live payments (MPGS, once a live merchant profile is issued) and any action that marks orders paid or refunded.
- **Live** CJ supplier orders (`CJ_ORDER_MODE=live`) and real supplier payments (`CJ_SUPPLIER_PAYMENTS=true`). Admin-approved CJ ordering is implemented and runs in CJ sandbox mode by default (Step 21).
- Production deployment and production credentials.
- Major dependency upgrades to clear `npm audit` advisories.
- Which exchange-rate source finance staff should use, and whether to switch on automatic rates (provider, attribution and terms of use).
- Policy decisions and legal review (`docs/POLICY_REVIEW.md`), then approval and publication of each policy.
- SMTP credentials for the qch.fyi mailbox (`orders@qch.fyi` suggested sender, `support@qch.fyi` replies) and SPF/DKIM/DMARC DNS records for qch.fyi.
- Couriers to use (domestic and international) and any verified international rates to enter in `/admin/shipping`.
- Legal review of the published policies (they were published on management instruction, not after legal review).
- No ESLint configuration exists in the repository; adding one (Next.js plugin) needs a decision.
