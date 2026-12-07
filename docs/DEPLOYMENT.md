# Deployment guide (Coolify)

> **Status: documentation only.** Nothing in this repository deploys automatically, and no
> production deployment has been performed. Dockerfiles are intentionally **not** included yet —
> they are waiting on the DevOps team's preferred base image and Coolify setup. Production
> deployment requires management approval.

## Architecture

| Component | Workspace | Public path | Default port |
| --- | --- | --- | --- |
| Storefront (customer shop) | `apps/storefront` | `/` | 3000 |
| Shared database package | `packages/db` | — | — |
| PostgreSQL | external (Coolify managed DB) | — | 5432 |

Each Next.js app is built and run as its **own service**. Both connect to the **same PostgreSQL
database** through the shared Prisma client in `packages/db`.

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
| `PAYSTACK_SECRET_KEY` / `PAYSTACK_PUBLIC_KEY` | no | **Leave empty.** Live payments are not approved. |

Store secrets only in Coolify's environment settings — never commit them; the repository is public.

## Build and start commands (from the repository root)

```bash
npm ci                                   # installs all workspaces + runs `prisma generate`
npm run db:deploy                        # apply pending migrations (needs DATABASE_URL)
npm run build:storefront                 # next build for the Storefront
npm run start:storefront                 # next start (honours $PORT)
```

Run `npm run db:deploy` **once per release** (e.g. as a pre-deploy/release command), not on every
container start of every service.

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
- Back up the database before applying migrations in production.

## Health checks
- Storefront: `GET /` should return 200. `GET /api/products` returns 200 with data when the
  database is reachable, or 503 with a setup message when it is not.
