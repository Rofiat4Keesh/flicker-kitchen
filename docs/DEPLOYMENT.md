# Deployment guide (Coolify)

> **Status: documentation only.** Nothing in this repository deploys automatically, and no
> production deployment has been performed. Dockerfiles are intentionally **not** included yet —
> they are waiting on the DevOps team's preferred base image and Coolify setup. Production
> deployment requires management approval.
>
> **Start here:** [COOLIFY.md](COOLIFY.md) is the step-by-step checklist (access needed, resources,
> minimum variables, post-deploy checks).

## Architecture

| Component | Workspace | Public path | Default port |
| --- | --- | --- | --- |
| Storefront (customer shop) | `apps/storefront` | `/` | 3000 |
| Admin Portal | `apps/admin` | `/admin` (Next.js `basePath`) | 3001 |
| Shared database package | `packages/db` | — | — |
| Image storage | persistent volume mounted at `UPLOAD_DIR` in **both** app containers | `/uploads/*`, `/admin/uploads/*` | — |
| PostgreSQL | external (Coolify managed DB) | — | 5432 |

Each Next.js app is built and run as its **own service**. Both connect to the **same PostgreSQL
database** through the shared Prisma client in `packages/db`.

### Routing: one public address
Customers use `https://<domain>/` and staff use `https://<domain>/admin`. Choose one option:

**A. Simplest (built in).** Only the **Storefront** gets the public domain. The Storefront forwards
`/admin` and `/admin/*` to the Admin service at `ADMIN_INTERNAL_URL` (default
`http://127.0.0.1:3001`). In Coolify, set `ADMIN_INTERNAL_URL` on the Storefront to the Admin
service's **internal** address, for example `http://<admin-service-name>:3001`. It must be set
**at build time**, because Next.js fixes rewrites when it builds. The Admin service then needs no
public domain.

**B. Reverse proxy.** Route `/admin` and `/admin/*` to the Admin service directly and everything
else to the Storefront. Do **not** strip the `/admin` prefix: the Admin app serves every page, API
and asset under `/admin`. Example Traefik rule: `PathPrefix(`/admin`)` → admin. With B, the
Storefront's forwarding is never reached.

### Image volume
Uploaded product images are written by the Admin Portal to `UPLOAD_DIR` and read by the
Storefront from the same path. Both containers must mount **the same persistent volume** at the
same `UPLOAD_DIR`. Files are never overwritten (each upload gets a new random name). Include this
volume in backups.

**Fallback (no shared volume).** If an image is not found on the Storefront's own disk, the
Storefront fetches it server-side from the Admin service at
`ADMIN_INTERNAL_URL/admin/uploads/...` and serves it (response header
`X-Flicker-Upload-Source: admin`). Only validated upload paths are requested and only real images
are passed on. For this to work, `ADMIN_INTERNAL_URL` must also be set on the Storefront **at run
time** (not only at build time), and the Admin service must keep its `UPLOAD_DIR` on a persistent
volume, or images are lost when the Admin container is replaced. A shared volume is still
recommended (faster, and images survive if the Admin service is down). **Settings → Shop
visibility check** in the Admin Portal shows whether images load in the shop.

## Temporary admin passwords (security)
- Never put admin passwords in the repository, in chat, or in tickets. Set them only as secret
  environment variables in Coolify.
- Any temporary password that has been shared outside Coolify (for example in a chat) must be
  treated as exposed: set a **new** value in Coolify before the first deploy.
- At first sign-in the account must choose its own password (enforced). After both accounts have
  signed in, **delete** `ADMIN_SUPERADMIN_PASSWORD` and `ADMIN_ADMIN_PASSWORD` from Coolify. Start-up
  never overwrites an existing account and never logs passwords.

## Prerequisites
- Node.js **>= 20.9** (Node 22 LTS recommended)
- PostgreSQL 14+ reachable from the app containers
- The whole repository must be available at build time (npm workspaces): build from the
  repository root, not from inside `apps/storefront`.

## Environment variables

### Storefront service
| Variable | Required | Notes |
| --- | --- | --- |
| `DATABASE_URL` | yes | PostgreSQL connection string (secret) |
| `NEXT_PUBLIC_SITE_URL` | yes | Public site URL, e.g. `https://flickerkitchensyn.com` |
| `PORT` | no | Defaults to 3000 |
| `MPGS_MERCHANT_ID` / `MPGS_API_PASSWORD` | no (enable card payments) | MPGS (Mastercard Payment Gateway Services) merchant profile from the acquiring bank (secret). A merchant ID starting with `TEST` runs in **test mode** (no money moves); any other ID is a **live** profile that takes real payments and also needs `MPGS_GATEWAY_URL`. Enables "Pay now" on unpaid orders (MPGS Hosted Checkout); results are verified server-side with Retrieve Order. Set the same values on the Admin service. MPGS is the only payment provider (Paystack removed) |
| `MPGS_GATEWAY_URL` | yes for a live merchant | Gateway address from the bank (test mode default `https://test-gateway.mastercard.com`). Must be an `https://….mastercard.com` address |
| `MPGS_API_VERSION` | no | REST API version, default `100` |
| `MPGS_MERCHANT_NAME` | no | Name shown on the payment page, default "Flicker Kitchen Synergy Ltd" |
| `MPGS_NOTIFICATION_SECRET` | no | Notification secret from the MPGS Merchant Administration; then set the notification URL to `https://<shop>/api/payments/mpgs/notification`. Optional: the return page already verifies each payment |
| (check) | — | After setting the credentials, **Admin → Settings → MPGS card payments** shows "Ready" with TEST or LIVE. Test payments never unlock dispatch in production; live payments do |
| `PAYMENT_CALLBACK_BASE_URL` | no | Public shop address MPGS returns customers to (default: the address of the request) |
| `PAYMENTS_ALLOW_TEST_DISPATCH` | no | Staging only. `true` lets staff dispatch parcels for orders paid in test mode. Leave unset in production: test payments move no money, so they never unlock dispatch |
| `UPLOAD_DIR` | yes (prod) | Absolute path of the shared image volume |
| `TURNSTILE_SITE_KEY` / `TURNSTILE_SECRET_KEY` | recommended | Cloudflare Turnstile (CAPTCHA). Site key is public; the **secret** is a secret. Create a widget at Cloudflare → Turnstile for the shop's hostname. When both are set, sign-in, registration, password reset, checkout, product reviews and order tracking show the challenge and every submission is verified server-side with Cloudflare's Siteverify (refused when missing, invalid or unverifiable). Unset = forms work without a challenge. Set the **same pair on the Admin service** (admin sign-in). Never use Cloudflare's published test keys in production |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM_NAME`, `SMTP_FROM_EMAIL`, `SMTP_REPLY_TO` | recommended | Transactional email over SMTP (built-in client on Node's `net`/`tls`, no extra service or package). Email is on when `SMTP_HOST`, `SMTP_PORT` and `SMTP_FROM_EMAIL` are valid. `SMTP_SECURE=true` = TLS from the first byte (port 465); `false` = STARTTLS, which is **required** (a server that does not offer it is refused). Certificates are always verified. `SMTP_USER`/`SMTP_PASSWORD` are **secrets** and are never shown, logged or returned. Sender is `"SMTP_FROM_NAME" <SMTP_FROM_EMAIL>` (default name "Flicker Kitchen"), with `Reply-To: SMTP_REPLY_TO`. Sends order confirmations, payment receipts (test payments marked TEST), self-service password reset links, shipped/delivered updates and staff alerts. Set the **same values on the Admin service**. Messages are stored in the `EmailMessage` table, de-duplicated, and failed sends are retried by the scheduled automation (up to 5 attempts) |
| `ADMIN_NOTIFICATION_EMAIL` | with SMTP | Staff inbox(es) for alerts (new order, payment received with a CJ approval reminder, supplier order failed). Comma-separated, max 5. Same value on both services |
| `FX_AUTO_SOURCE_URL` | no | Automatic exchange-rate provider (ExchangeRate-API format, base NGN). Default `https://open.er-api.com/v6/latest/NGN`. Only contacted when staff switch on automatic rates in `/admin/currency` (off by default; needs approval). Set the same value on both services |
| `COOKIE_SECURE` | no | Leave unset. Customer sign-in cookies are Secure when the request is HTTPS (read from `X-Forwarded-Proto`). `true` / `false` force it either way |
| `NODE_ENV` | run time | `production`. Run time only: set at build time it skips dev packages and the build fails |
| `ADMIN_INTERNAL_URL` | build time (option A) and run time (image fallback) | Internal address of the Admin service (default `http://127.0.0.1:3001`) |

### Admin Portal service
| Variable | Required | Notes |
| --- | --- | --- |
| `DATABASE_URL` | yes | Same database as the Storefront (secret) |
| `UPLOAD_DIR` | yes | Same volume path as the Storefront |
| `PORT` | — | Fixed at 3001 (`next start -p 3001`), so it works the same on Windows and Linux. Set the Coolify port to 3001 |
| `UPLOAD_MAX_BYTES` | no | Max image size, default 5242880 (5 MB) |
| `ADMIN_SESSION_TTL_HOURS` | no | Session lifetime, default 12 |
| `ADMIN_COOKIE_SECURE` | no | Leave unset. By default the cookie is Secure when the visitor uses HTTPS and not Secure on plain `http://` preview hosts (browsers drop Secure cookies on http, which caused the sign-in loop). `true` forces Secure (http sign-in then fails with a clear message) |
| `LOW_STOCK_THRESHOLD` | no | Default 5 |
| `TRUSTED_PROXY_HOPS` | no | Number of reverse proxies in front of the app (default 1); used to read the real client IP for login rate limiting |
| `ADMIN_SUPERADMIN_EMAIL` / `ADMIN_SUPERADMIN_PASSWORD` / `ADMIN_SUPERADMIN_NAME` | first deploy | Creates the initial **Super Admin** at start-up if that email does not exist yet. Never overwrites an existing account. The password is temporary: it must be changed at first sign-in. Remove the password variable afterwards |
| `ADMIN_ADMIN_EMAIL` / `ADMIN_ADMIN_PASSWORD` / `ADMIN_ADMIN_NAME` | first deploy | Same, for the initial **Admin** |
| `ADMIN_BOOTSTRAP_EMAIL` / `ADMIN_BOOTSTRAP_PASSWORD` | legacy | Still accepted as the Super Admin variables |
| `FX_AUTO_SOURCE_URL` | no | Same as the Storefront |
| `MPGS_MERCHANT_ID`, `MPGS_API_PASSWORD`, `MPGS_GATEWAY_URL`, `PAYMENTS_ALLOW_TEST_DISPATCH` | no | Same as the Storefront (the Admin uses them to show payment state and enforce the dispatch rule) |
| `TURNSTILE_SITE_KEY` / `TURNSTILE_SECRET_KEY` | recommended | Same pair as the Storefront: protects admin sign-in |
| `CJ_API_KEY` | no | **Secret.** CJdropshipping API key (CJ account → Authorization → API). Enables **Admin → More → CJdropshipping**: search the CJ catalogue, import and **publish** products (price = CJ US$ price + markup, default 10%, converted at the shop's USD rate), update prices and stock, and send **admin-approved** paid orders to CJ. Admin service only; never on the Storefront. The key is exchanged for a 180-day access token kept in memory only |
| `CJ_SHIP_TO` | with CJ | `customer` (default, the only supported value): CJ ships straight to the customer's delivery address |
| `CJ_ORDER_MODE` | with CJ | `sandbox` (default): approved orders become **CJ sandbox** orders (simulated: nothing bought or shipped). `live`: real CJ orders, and only for orders with a real (non-test) customer payment. Keep `sandbox` until management approves live supplier orders |
| `CJ_SUPPLIER_PAYMENTS` | no | Leave unset. `true` makes the system pay CJ from the CJ balance right after an admin approves an order in **live** mode. Unset: staff pay each CJ order in the CJ account (sandbox payments are always simulated by CJ) |
| `AUTOMATION_SECRET` | recommended | **Secret**, 32+ random characters (e.g. `openssl rand -hex 32`). Enables `POST /admin/api/automation/run` for the Coolify scheduled task: syncs CJ prices, stock, order status and tracking. It never approves, submits or pays supplier orders |
| `SMTP_*`, `ADMIN_NOTIFICATION_EMAIL` | recommended | Same values as the Storefront (shipping updates, staff alerts, "Email link to customer", Admin → Emails test send) |
| `NEXT_PUBLIC_SITE_URL` (or `STOREFRONT_URL`) | with SMTP | Public shop address for links in emails sent by the Admin service |
| `CREDENTIALS_ENCRYPTION_KEY` | yes, to save credentials in the Admin | **Secret.** 32 random bytes (`openssl rand -base64 32` or 64 hex characters); any other value of at least 32 characters is accepted too (a key is derived with HKDF-SHA256). Shorter values are refused with the reason shown on the page. Same value on **both** services. Encrypts credentials saved in **Admin → API & Integrations** (AES-256-GCM, provider/environment/name bound as authenticated data). Without it the page works read-only and integrations use the Coolify variables. `CREDENTIALS_ENCRYPTION_KEY_PREVIOUS` may hold the old key while rotating. `CREDENTIALS_REFRESH_SECONDS` (default 30) sets how often each server reloads saved credentials |
| `AUTO_MIGRATE` | no | The admin start command runs `prisma migrate deploy` (non-destructive) before starting. Set `false` to run migrations yourself |

Store secrets only in Coolify's environment settings — never commit them; the repository is public.

## Build and start commands (from the repository root)

```bash
npm ci                                   # installs all workspaces + runs `prisma generate`
npm run db:deploy                        # apply pending migrations (needs DATABASE_URL)
npm run build:storefront                 # Storefront service
npm run start:storefront                 # next start (honours $PORT)

npm run build:admin                      # Admin service
npm run start:admin                      # next start on port 3001
```

### Database tables and the first admin accounts (automatic)
`npm run start:admin` (and `npm start`) first runs `scripts/migrate-on-start.mjs`, which applies
pending migrations with `prisma migrate deploy`. It only adds what is missing and never resets data.
Then, as the Admin Portal starts, it creates the Super Admin and Admin from the
`ADMIN_SUPERADMIN_*` / `ADMIN_ADMIN_*` variables if those emails do not exist yet. Existing accounts
are never changed, so redeploying is safe. Results are logged as `[migrate]` and `[provision]`
lines (passwords are never logged).

To do the same by hand: `npm run db:deploy`, then `npm run admin:bootstrap` with the same variables.
Further admin users are created at `/admin/users`.

## Database migrations
- Migrations live in `packages/db/prisma/migrations` and are applied with `prisma migrate deploy`.
- `20261207000000_init` is the **baseline** that creates the original tables
  (Category, Product, ProductImage, Customer, Order, OrderItem).
- **If a database already exists** that was created earlier with `prisma db push` or an
  uncommitted `migrate dev --name init`, do **not** run the baseline against it. Instead, after
  confirming its tables match the schema, mark the baseline as applied:
  ```bash
  cd packages/db && npx prisma migrate resolve --applied 20261207000000_init
  ```
- `20261207010000_admin_auth` is **additive only**: it creates the `AdminRole` enum and the
  `AdminUser` and `AdminSession` tables. No existing table is altered.
- `20261209000000_shipping_multicurrency` is **additive only**: adds GBP and EUR to the currency
  enum, optional weight/dimension columns on Product, shipping and rate snapshot columns on Order,
  a `kind` column on ExchangeRate (existing rows become MANUAL) and the `ShippingZone` table.
- `20261210000000_shipping_international_shipments` is **additive only**: new enums and columns on
  ShippingZone (kind, countries, rate mode, express), Product (supplier, dispatch location, HS code,
  origin) and Order (country, delivery option, courier, quotation), and new tables Courier, Supplier,
  DispatchLocation, Shipment and ShipmentItem. Its only data step creates a Supplier row for each
  distinct existing `Product.supplierName` and links the products; no row is changed otherwise.
- `20261211000000_payments_sandbox` is **additive only**: payment provider, test-mode flag and paid time on Order, and a `PaymentTransaction` table (one row per payment attempt).
- `20261212000000_payments_mpgs` is **additive only**: `checkoutSessionId` and `successIndicator` columns on `PaymentTransaction` (MPGS Hosted Checkout). Existing payment records are unchanged.
- Back up the database before applying migrations in production.

## After deploying this version
- In `/admin/shipping`, **Add Nigeria's geopolitical zones** creates six inactive zones (states
  grouped, no fees, no estimate). Enter the agreed base fee, included kg, fee per extra kg and
  approved estimate for each, then make it active. Add product weights (and dimensions for bulky
  items). Until then checkout keeps showing "delivery fee to be confirmed".
- In `/admin/currency` (Finance Manager or above): record manual USD/GBP/EUR rates from the approved
  source, tick the currencies to offer and save. Automatic rates stay off unless management approves
  the provider; then tick **Update rates automatically** and press **Update now**. A manual rate
  always takes priority unless staff choose the automatic rate for that currency.
- Check **Settings → Shop visibility check**: it lists Active products without images and image
  files missing from `UPLOAD_DIR` (a sign the two services do not share the volume).
- On start the Admin Portal (once per database):
  - checks that **all 36 states and the FCT** resolve to an active zone with a delivery fee. If any
    state has no rate (for example a zone was deactivated, or a zone covering it has no fee), it
    applies the **seven approved Nigerian zones** and weight bands (other active domestic zones are
    deactivated, never deleted; recorded in the audit log). If every state already has a rate, it
    changes nothing. This check runs once per configuration version (marker `shipping.approvedConfig`,
    version 2). After that, staff changes in `/admin/shipping` are never overwritten. The
    **State check** table on that page lists the zone, fee, estimate and status for each state;
  - creates the **provisional international rate** once (zone "International (provisional)", all
    countries without their own zone: ₦42,000 for the first 2 kg, then ₦21,000 per kg, "10–20 business
    days (provisional rate)"), unless an "all other countries" zone already exists. Staff can edit,
    switch off or replace it; a zone listing a country takes priority. Marker `shipping.provisionalInternational`;
  - updates the Shipping, Billing and FAQ policies to system text set 4 (provisional international
    rate) where the live version is still the system's own text; a policy staff have edited is kept;
  - **publishes the 12 system policies** that have no published version (marked "not a legal
    review"). A policy staff already published, or unpublish later, is never replaced.

## Health checks
- Storefront: `GET /api/health` returns 200 `{ ok: true, activeProducts, totalProducts, fingerprint }`
  when the database is reachable, or 503. Use it as the Coolify health check. `GET /` should return 200.
- If the shop says "New products are coming soon": open the Admin dashboard. It explains whether no
  product is Active yet (use Publish) or the Storefront uses a different `DATABASE_URL` from the
  Admin Portal (the shop connection check compares both).
- Admin: `GET /admin/login` should return 200.

## Known operational limits
- Login rate limiting is kept in memory per Admin process; run **one** Admin instance (or accept
  per-instance limits). It resets when the process restarts.
