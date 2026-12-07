# Development status

_Last updated: Step 3 (checkout, orders and customer accounts), on top of Steps 1–2._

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
| Shipping, returns and FAQ pages | Partially implemented | Pages exist with contact details; the policy text needs management approval (no business rules invented) |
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
| Terms / shipping / returns / privacy links at checkout | Partially implemented | Links point to `/policies/...`; the policy pages are the next step |

## Testing commands and results (this environment)

| Command | Result |
| --- | --- |
| `npm run typecheck` (db, storefront, admin) | passed |
| `npm run build:storefront`, `npm run build:admin` | passed |
| `npm run test:unit` | 22 tests, 22 passed |
| `npm run test:integration` (fresh PostgreSQL 16 database; all 4 migrations; both apps built and started with `next start`) | 47 tests, 47 passed |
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

## Outstanding / known limitations
- **Audit log**: stock movements and order events are recorded (Step 3); a general audit log of
  other admin actions (products, users, settings) is not built yet.
- **Login rate limiter is in-memory** (per process, resets on restart). A database- or
  Redis-backed limiter would need approval (a new table or service).
- **Admin user deletion** is not offered on purpose: users are deactivated, which keeps the history.
- **Delivery fees** are not calculated: no approved rates exist, so staff confirm them with the customer.
- **Emails** (order confirmation, password reset) are not sent: no email provider is configured.
- **Product photos from external URLs** (the demo products use Unsplash) could not be loaded in the development sandbox; uploaded images were verified instead.
- **Category images** are entered as a URL; there is no category image upload yet.
- **`npm audit`** reports advisories in transitive dependencies of `prisma@6` and `next@15`. The
  only fixes are major upgrades (`prisma@7`, `next@16`) → **requires approval**.
- Unit tests use the glob form of `node --test`, which needs **Node 22+** (the apps themselves run on Node >= 20.9).
- **Not deployed**; Dockerfiles, Coolify services, the `/admin` proxy rule and the upload volume are waiting on DevOps.

## Requires management approval
- Live payments (Paystack) and any action that marks orders paid or refunded.
- Supplier integrations or automatic supplier ordering.
- Production deployment and production credentials.
- Major dependency upgrades to clear `npm audit` advisories.
- An email provider for order and account emails.
- Delivery rates and carriers to show at checkout.
