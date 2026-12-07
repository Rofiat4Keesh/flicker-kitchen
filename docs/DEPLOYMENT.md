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

### Routing (reverse proxy / Coolify domains)
On the public domain, route **`/admin` and `/admin/*` to the Admin service** and everything else to
the Storefront service. The Admin app already serves every page, API and asset under `/admin`, so
the proxy must **not** strip the prefix. Example (Traefik rule): `PathPrefix(`/admin`)` → admin.

### Image volume
Uploaded product images are written by the Admin Portal to `UPLOAD_DIR` and read by the
Storefront from the same path. Both containers must mount **the same persistent volume** at the
same `UPLOAD_DIR`. Files are never overwritten (each upload gets a new random name). Include this
volume in backups.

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

| `UPLOAD_DIR` | yes (prod) | Absolute path of the shared image volume |

### Admin Portal service
| Variable | Required | Notes |
| --- | --- | --- |
| `DATABASE_URL` | yes | Same database as the Storefront (secret) |
| `UPLOAD_DIR` | yes | Same volume path as the Storefront |
| `PORT` | — | Fixed at 3001 (`next start -p 3001`), so it works the same on Windows and Linux. Set the Coolify port to 3001 |
| `UPLOAD_MAX_BYTES` | no | Max image size, default 5242880 (5 MB) |
| `ADMIN_SESSION_TTL_HOURS` | no | Session lifetime, default 12 |
| `ADMIN_COOKIE_SECURE` | no | Defaults to secure in production. Only set `false` for a non-HTTPS internal test host |
| `LOW_STOCK_THRESHOLD` | no | Default 5 |
| `TRUSTED_PROXY_HOPS` | no | Number of reverse proxies in front of the app (default 1); used to read the real client IP for login rate limiting |
| `ADMIN_BOOTSTRAP_EMAIL` / `ADMIN_BOOTSTRAP_PASSWORD` / `ADMIN_BOOTSTRAP_NAME` | one-off | Only for `npm run admin:bootstrap`; remove afterwards |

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

### First Owner account (once, after the first migration)
```bash
ADMIN_BOOTSTRAP_EMAIL=... ADMIN_BOOTSTRAP_PASSWORD=... npm run admin:bootstrap
```
The script does nothing if an active Owner already exists and never prints the password.
Further admin users are created by the Owner at `/admin/users`.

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
- `20261207010000_admin_auth` is **additive only**: it creates the `AdminRole` enum and the
  `AdminUser` and `AdminSession` tables. No existing table is altered.
- Back up the database before applying migrations in production.

## Health checks
- Storefront: `GET /` should return 200. `GET /api/products` returns 200 with data when the
  database is reachable, or 503 with a setup message when it is not.
- Admin: `GET /admin/login` should return 200.

## Known operational limits
- Login rate limiting is kept in memory per Admin process; run **one** Admin instance (or accept
  per-instance limits). It resets when the process restarts.
