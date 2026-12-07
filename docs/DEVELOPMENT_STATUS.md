# Development status

_Last updated: Phase 1 — Step 1 (monorepo foundation)._

Status classifications follow `CLAUDE.md` §12.

| Area | Status | Notes |
| --- | --- | --- |
| npm workspaces monorepo (`apps/storefront`, `packages/db`) | Completed and verified | `npm install`, typecheck and `next build` run in CI-less cloud environment |
| Storefront moved unchanged | Completed and verified | Same pages/components; `/`, `/shop` return 200 from `next start` |
| Shared Prisma schema + client (`@flicker/db`) | Completed and verified | Storefront imports the client via `@flicker/db` |
| Baseline migration `20261207000000_init` | Completed and verified | Applied with `prisma migrate deploy` to a disposable PostgreSQL 16 |
| `/api/products` customer-safe fields only | Completed and verified | Manually verified a product with supplier data returns no `supplierName`/`supplierSku`/`stockQuantity` |
| Lockfile, `engines` Node >= 20.9 | Completed and verified | `package-lock.json` committed |
| Deployment documentation | Implemented but not verified | `docs/DEPLOYMENT.md`; not exercised on Coolify (no deployment approved) |
| Dockerfiles | Not implemented | Waiting on DevOps |
| ESLint configuration | Not implemented | `next lint` script kept; adding `@eslint/eslintrc` is not approved |
| Admin Portal (`/admin`) | Not implemented | Delivered in the stacked follow-up PR |
| Storefront reads live catalogue on `/` and `/shop` | Not implemented | Pages still use the illustrative starter catalogue |
| Cart, checkout, customer accounts | Not implemented | |
| Live payments | Requires management approval | Disabled |

## Known issues / risks
- `npm audit` reports advisories in transitive dependencies of `prisma@6` (deepmerge-ts, effect)
  and in the PostCSS copy bundled by `next@15`. The only offered fixes are major upgrades
  (`prisma@7`, `next@16`), which change the approved stack versions and **require approval**.
- The root `db:seed` script was removed because `prisma/seed.ts` never existed.
