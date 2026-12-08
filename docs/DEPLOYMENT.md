# Deployment guide (Coolify)

> **Status: documentation only.** Nothing in this repository deploys automatically, and no
> production deployment has been performed. Dockerfiles are intentionally **not** included yet —
> they are waiting on the DevOps team's preferred base image and Coolify setup. Production
> deployment requires management approval.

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
| `PAYSTACK_SECRET_KEY` | no (enables sandbox payments) | A Paystack **test** secret key (`sk_test_…`, secret). Enables the "Pay now" button on unpaid orders; payments are verified server-side with Paystack. A live key (`sk_live_…`) is **refused** and payments stay off: live payments are not approved. Set the same value on the Admin service. In the Paystack dashboard set the webhook URL to `https://<shop>/api/payments/paystack/webhook` |
| (check) | — | After setting the key, **Admin → Settings → Paystack sandbox** shows "Ready". Test with Paystack's test cards; test payments never unlock dispatch in production |
| `PAYMENT_CALLBACK_BASE_URL` | no | Public shop address Paystack returns customers to (default: the address of the request) |
| `PAYMENTS_ALLOW_TEST_DISPATCH` | no | Staging only. `true` lets staff dispatch parcels for orders paid in test mode. Leave unset in production: test payments move no money, so they never unlock dispatch |
| MPGS (Mastercard Payment Gateway Services) | — | **Disabled: no MPGS code or variables exist yet.** It is added only once the merchant credentials are issued and the integration is approved (sandbox first). Until then checkout places orders as *Pending payment / Unpaid* and takes no payment. |
| `UPLOAD_DIR` | yes (prod) | Absolute path of the shared image volume |
| `FX_AUTO_SOURCE_URL` | no | Automatic exchange-rate provider (ExchangeRate-API format, base NGN). Default `https://open.er-api.com/v6/latest/NGN`. Only contacted when staff switch on automatic rates in `/admin/currency` (off by default; needs approval). Set the same value on both services |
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
| `PAYSTACK_SECRET_KEY`, `PAYMENTS_ALLOW_TEST_DISPATCH` | no | Same as the Storefront (the Admin uses them to show payment state and enforce the dispatch rule) |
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
