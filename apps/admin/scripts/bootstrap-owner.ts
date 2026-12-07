/**
 * Creates the initial Super Admin and Admin accounts from environment variables
 * (see src/server/provision.ts). The Admin Portal also does this automatically at start-up.
 *
 *   ADMIN_SUPERADMIN_EMAIL=... ADMIN_SUPERADMIN_PASSWORD='...' \
 *   ADMIN_ADMIN_EMAIL=... ADMIN_ADMIN_PASSWORD='...' DATABASE_URL=postgresql://... npm run admin:bootstrap
 *
 * Safe to re-run: existing accounts are never modified. Passwords are never printed.
 */
import { prisma } from '@flicker/db';
import { provisionAdmins } from '../src/server/provision';

provisionAdmins()
  .then((results) => {
    for (const r of results) console.log(r.message);
    if (results.some((r) => r.outcome === 'invalid')) process.exitCode = 1;
    if (results.every((r) => r.outcome === 'skipped')) {
      console.error('No admin credentials were provided. Set ADMIN_SUPERADMIN_EMAIL and ADMIN_SUPERADMIN_PASSWORD (and optionally ADMIN_ADMIN_*).');
      process.exitCode = 1;
    }
    if (results.some((r) => r.outcome === 'created')) console.log('Remove the *_PASSWORD variables from the environment once the accounts have signed in.');
  })
  .catch((err) => {
    console.error(`Bootstrap failed: ${err instanceof Error ? err.message : err}`);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
