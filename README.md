# FLICKER KITCHEN SYNERGY LTD — E-commerce platform

Next.js App Router · React · TypeScript · Tailwind CSS · PostgreSQL · Prisma, organised as an
npm workspaces monorepo so the customer Storefront and the Admin Portal are built and deployed
independently while sharing one database, schema and Prisma client.

```
apps/
  storefront/     Customer-facing Next.js app (served at /)
  admin/          Independent Admin Portal Next.js app (served at /admin, basePath)
packages/
  db/             Shared Prisma schema, migrations, Prisma client and image storage (@flicker/db)
scripts/
  test-integration.sh    End-to-end tests against real servers + a disposable PostgreSQL
docs/
  DEPLOYMENT.md          How DevOps builds and runs each app (Coolify)
  DEVELOPMENT_STATUS.md  What is implemented / verified / outstanding
  STAGING_PREVIEW.md     How DevOps sets up a private test copy on Coolify for review
  LOCAL_PREVIEW.md       How to preview the site on a Windows PC (start-preview.bat)
```

## Requirements
- Node.js **20.9 or newer** (see `engines` in `package.json`)
- PostgreSQL 14+ (developed and tested against PostgreSQL 16)

## Run locally

1. Install dependencies from the repository root (this also generates the Prisma client):
   ```bash
   npm install
   ```
2. Configure environment variables (never commit real values — `.env*` files are git-ignored):
   - `packages/db/.env` → `DATABASE_URL` (used by the Prisma CLI). Copy `packages/db/.env.example`.
   - `apps/storefront/.env.local` → copy `apps/storefront/.env.example`.
   - `apps/admin/.env.local` → copy `apps/admin/.env.example`.
   - Set **the same absolute `UPLOAD_DIR`** for both apps so uploaded product images show in the shop.
3. Create the database tables:
   ```bash
   npm run db:deploy      # apply committed migrations (production-safe)
   # or, while changing the schema during development:
   npm run db:migrate
   ```
4. *(Optional, development only)* Add four clearly-marked demo products (SKU prefix `DEMO-`) so
   the shop has something to click. Safe to run more than once; refuses to run when `NODE_ENV=production`:
   ```bash
   npm run db:seed:demo
   ```
   Delete or archive them any time from the Admin Portal.
5. Create the first Super Admin (and optionally Admin) account. Credentials come from environment
   variables, never from code; the password is temporary and must be changed at first sign-in:
   ```bash
   ADMIN_SUPERADMIN_EMAIL=you@example.com ADMIN_SUPERADMIN_PASSWORD='a long passphrase' \
   DATABASE_URL=postgresql://... npm run admin:bootstrap
   ```
   In production the Admin Portal does this (and applies migrations) automatically at start-up.
6. Start everything with **one command**:
   ```bash
   npm run dev
   ```
   - Shop (customers): **http://localhost:3000**
   - Admin Portal (staff): **http://localhost:3000/admin**

   The Admin Portal is still its own app (it runs internally on port 3001). The Storefront
   forwards every `/admin` address to it, so you only ever use port 3000.
   For production mode: `npm run build` then `npm start` (same addresses).

## Useful scripts (run from the repository root)
| Script | What it does |
| --- | --- |
| `npm run db:generate` | Regenerate the Prisma client from `packages/db/prisma/schema.prisma` |
| `npm run db:migrate` | Create/apply a development migration (`prisma migrate dev`) |
| `npm run db:deploy` | Apply committed migrations (`prisma migrate deploy`) — use in staging/production |
| `npm run db:seed:demo` | Development only: add/refresh 4 demo products (SKU `DEMO-…`, supplier `DEMO FIXTURE`) |
| `npm run dev` | **Shop at http://localhost:3000 and Admin Portal at http://localhost:3000/admin** (development) |
| `npm start` | The same two addresses in production mode (run `npm run build` first) |
| `npm run dev:storefront` | Storefront dev server on port 3000 only |
| `npm run dev:admin` | Admin Portal dev server only (internal port 3001) |
| `npm run build` | Generate Prisma client and build both apps |
| `npm run typecheck` | TypeScript checks for every workspace |
| `npm run admin:bootstrap` | Create the initial Super Admin / Admin from `ADMIN_SUPERADMIN_*` / `ADMIN_ADMIN_*` (never overwrites) |
| `npm run test:unit` | Unit tests (Node's built-in test runner; Node 22+) |
| `npm run test:integration` | Builds and starts both apps against `TEST_DATABASE_URL` (a fresh, disposable database whose name contains `test`) and runs the HTTP tests |

## Admin Portal at a glance
- Email + password sign-in (scrypt hashing, server-side sessions in `AdminSession`, httpOnly
  `SameSite=Lax` cookie (Secure on HTTPS) scoped to `/admin`, 12 h expiry, login rate limiting).
- Roles enforced on the server for every API route and page:
  **Super Admin** (everything), **Admin** (everything except system settings; can manage only
  junior staff accounts), **Product Manager**, **Order Manager**, **Finance Manager** and
  **Support Staff** (each limited to their own area). New accounts and password resets use a
  temporary password that must be changed at first sign-in.
- Dashboard, products (all fields, images), categories, inventory, orders (fulfilment statuses
  only — no payment actions), customers (read-only), admin users, settings (read-only status).

## Important notes
- The homepage and `/shop` read **active products from the shared database**, so products
  created or edited in the Admin Portal appear immediately. Only while the database has no active
  products (or is unreachable) do they fall back to the clearly labelled starter preview in
  `apps/storefront/src/lib/products.ts`.
- `GET /api/products` reads active products from PostgreSQL and returns **customer-safe fields
  only** — supplier name, supplier SKU and exact stock quantity are never exposed publicly.
- Add-to-cart is a visual prototype only. Persistent cart, customer accounts, checkout and payment
  verification are not implemented yet. **Live payments are disabled** pending management approval.
- Never put secret keys in `NEXT_PUBLIC_` variables. Keep payment credentials (MPGS merchant ID and API password) server-side.
- Never mark an order paid based only on a browser redirect. Verify payment server-side using the
  payment provider and a signed webhook.

## Brand details
FLICKER KITCHEN SYNERGY LTD · RC 9414504  
House 6 A Close, Rock Face Estate, Arab Road, Kubwa, Abuja, Nigeria  
contact@flickerkitchensyn.com · +234 907 129 1351  
https://flickerkitchensyn.com
