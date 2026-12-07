/**
 * Creates the first Owner account from environment variables. Never hardcode credentials.
 *
 *   ADMIN_BOOTSTRAP_EMAIL=owner@example.com ADMIN_BOOTSTRAP_PASSWORD='a long secret' \
 *   DATABASE_URL=postgresql://... npm run admin:bootstrap
 *
 * Safe to re-run: if any active Owner already exists it does nothing (unless the email matches
 * an existing account, which is left unchanged). It never prints the password.
 */
import { prisma } from '@flicker/db';
import { hashPassword } from '../src/lib/auth/password';
import { emailSchema, passwordSchema } from '../src/lib/validation';

async function main() {
  const email = emailSchema.safeParse(process.env.ADMIN_BOOTSTRAP_EMAIL ?? '');
  const password = passwordSchema.safeParse(process.env.ADMIN_BOOTSTRAP_PASSWORD ?? '');
  const name = (process.env.ADMIN_BOOTSTRAP_NAME ?? 'Owner').trim().slice(0, 120) || 'Owner';
  if (!email.success) throw new Error('ADMIN_BOOTSTRAP_EMAIL is missing or not a valid email address.');
  if (!password.success) throw new Error(`ADMIN_BOOTSTRAP_PASSWORD is missing or too short: ${password.error.issues[0]?.message}`);

  const existingOwners = await prisma.adminUser.count({ where: { role: 'OWNER', isActive: true } });
  if (existingOwners > 0) {
    console.log(`An active Owner already exists (${existingOwners}). Nothing to do. Manage further admins from /admin/users.`);
    return;
  }
  const existing = await prisma.adminUser.findUnique({ where: { email: email.data } });
  if (existing) {
    throw new Error(`An admin account with email ${email.data} already exists but no active Owner does. Resolve this manually; the script will not modify existing accounts.`);
  }
  const owner = await prisma.adminUser.create({
    data: { email: email.data, name, role: 'OWNER', passwordHash: await hashPassword(password.data) },
  });
  console.log(`Created Owner account ${owner.email} (id ${owner.id}). Remove ADMIN_BOOTSTRAP_PASSWORD from the environment now.`);
}

main()
  .catch((err) => {
    console.error(`Bootstrap failed: ${err instanceof Error ? err.message : err}`);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
