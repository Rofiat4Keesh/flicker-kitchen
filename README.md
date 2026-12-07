# FLICKER KITCHEN SYNERGY LTD — E-commerce platform

Next.js App Router · React · TypeScript · Tailwind CSS · PostgreSQL · Prisma, organised as an
npm workspaces monorepo so the customer Storefront and the (upcoming) Admin Portal are built
and deployed independently while sharing one database, schema and Prisma client.

```
apps/
  storefront/     Customer-facing Next.js app (served at /)
packages/
  db/             Shared Prisma schema, migrations and Prisma client (@flicker/db)
docs/
  DEPLOYMENT.md          How DevOps builds and runs each app (Coolify)
  DEVELOPMENT_STATUS.md  What is implemented / verified / outstanding
```

The independent Admin Portal (`apps/admin`, served under `/admin`) is delivered in the
follow-up Phase 1 pull request that is stacked on this one.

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
3. Create the database tables:
   ```bash
   npm run db:deploy      # apply committed migrations (production-safe)
   # or, while changing the schema during development:
   npm run db:migrate
   ```
4. Start the Storefront: `npm run dev:storefront` → http://localhost:3000

## Useful scripts (run from the repository root)
| Script | What it does |
| --- | --- |
| `npm run db:generate` | Regenerate the Prisma client from `packages/db/prisma/schema.prisma` |
| `npm run db:migrate` | Create/apply a development migration (`prisma migrate dev`) |
| `npm run db:deploy` | Apply committed migrations (`prisma migrate deploy`) — use in staging/production |
| `npm run dev:storefront` | Storefront dev server on port 3000 |
| `npm run build` | Generate Prisma client and build the Storefront |
| `npm run typecheck` | TypeScript checks for every workspace |

## Important notes
- The homepage and `/shop` still use the small illustrative catalogue in
  `apps/storefront/src/lib/products.ts`. Replace it with approved products and real photography
  before launch.
- `GET /api/products` reads active products from PostgreSQL and returns **customer-safe fields
  only** — supplier name, supplier SKU and exact stock quantity are never exposed publicly.
- Add-to-cart is a visual prototype only. Persistent cart, customer accounts, checkout and payment
  verification are not implemented yet. **Live payments are disabled** pending management approval.
- Never put secret keys in `NEXT_PUBLIC_` variables. Keep Paystack secret keys server-side.
- Never mark an order paid based only on a browser redirect. Verify payment server-side using the
  payment provider and a signed webhook.

## Brand details
FLICKER KITCHEN SYNERGY LTD · RC 9414504  
House 6 A Close, Rock Face Estate, Arab Road, Kubwa, Abuja, Nigeria  
contact@flickerkitchensyn.com · +234 907 129 1351  
https://flickerkitchensyn.com
