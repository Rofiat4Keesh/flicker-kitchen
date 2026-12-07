# FLICKER KITCHEN SYNERGY LTD — Storefront starter

A full-stack Next.js App Router starter using React, TypeScript, Tailwind CSS, PostgreSQL and Prisma.

## Included in this first build
- Branded responsive homepage and `/shop` catalogue preview
- FLICKER palette and typography direction
- Product card component and NGN/USD price formatter
- Prisma data model for categories, products, customers, orders and order items
- PostgreSQL Prisma client singleton
- `GET /api/products` endpoint for active products
- Environment variable template

## Run locally

1. Install Node.js 20.9+ and PostgreSQL.
2. Copy `.env.example` to `.env` and set `DATABASE_URL`.
3. Install packages: `npm install`
4. Generate Prisma client: `npx prisma generate`
5. Create database tables: `npx prisma migrate dev --name init`
6. Start the dev server: `npm run dev`
7. Open http://localhost:3000

## Important setup notes
- The homepage currently uses a small illustrative product catalogue in `src/lib/products.ts`. Replace it with approved supplier products and real product photography before launch.
- The product API reads from PostgreSQL. Until migrations and database access are configured, it will return a setup message.
- Add-to-cart is currently a visual prototype interaction only. A persistent cart, customer authentication, checkout, payment verification, admin roles and supplier integrations are not implemented yet.
- Do not add secret keys to `NEXT_PUBLIC_` variables. Keep Paystack secret keys server-side.
- Currency display supports NGN and USD, but checkout conversion and FX rate sourcing must be implemented and audited before accepting payments in USD.
- Never mark an order paid based only on a browser redirect. Verify payment server-side using the payment provider and a signed webhook.

## Suggested next implementation steps
1. Connect the database and seed approved categories/products.
2. Build persistent cart and customer accounts.
3. Implement shipping rules and order creation.
4. Add Paystack initialization, server-side verification and webhook handling.
5. Build protected admin dashboard and supplier fulfilment workflow.

## Brand details
FLICKER KITCHEN SYNERGY LTD · RC 9414504  
House 6 A Close, Rock Face Estate, Arab Road, Kubwa, Abuja, Nigeria  
contact@flickerkitchensyn.com · +234 907 129 1351  
https://flickerkitchensyn.com
