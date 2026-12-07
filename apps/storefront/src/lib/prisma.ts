// The Prisma client lives in the shared @flicker/db workspace package so the
// Storefront and Admin Portal use one schema, one client and one database.
export { prisma } from '@flicker/db';
