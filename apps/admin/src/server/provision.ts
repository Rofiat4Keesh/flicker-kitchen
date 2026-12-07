/**
 * Initial admin account provisioning from environment variables (e.g. Coolify secrets).
 *
 *   ADMIN_SUPERADMIN_EMAIL / ADMIN_SUPERADMIN_PASSWORD / ADMIN_SUPERADMIN_NAME   -> Super Admin
 *   ADMIN_ADMIN_EMAIL      / ADMIN_ADMIN_PASSWORD      / ADMIN_ADMIN_NAME        -> Admin
 *   (ADMIN_BOOTSTRAP_EMAIL / ADMIN_BOOTSTRAP_PASSWORD are still accepted for the Super Admin.)
 *
 * Runs at every Admin Portal start and from `npm run admin:bootstrap`. It is idempotent:
 * an account whose email already exists is NEVER modified (its password is not overwritten on
 * redeploy). New accounts must change their temporary password at first sign-in, so the value in
 * the environment stops working as soon as the owner chooses their own. Passwords are never logged.
 */
import { prisma, Prisma, type AdminRole } from '@flicker/db';
import { hashPassword } from '../lib/auth/password';
import { emailSchema, passwordSchema } from '../lib/validation';

type Env = Record<string, string | undefined>;
type Spec = { role: AdminRole; label: string; email?: string; password?: string; name?: string; vars: string };

export type ProvisionResult = { role: AdminRole; email?: string; outcome: 'created' | 'exists' | 'skipped' | 'invalid'; message: string };

function specs(env: Env): Spec[] {
  return [
    {
      role: 'SUPER_ADMIN', label: 'Super Admin', vars: 'ADMIN_SUPERADMIN_EMAIL/ADMIN_SUPERADMIN_PASSWORD',
      email: env.ADMIN_SUPERADMIN_EMAIL || env.ADMIN_BOOTSTRAP_EMAIL,
      password: env.ADMIN_SUPERADMIN_PASSWORD || env.ADMIN_BOOTSTRAP_PASSWORD,
      name: env.ADMIN_SUPERADMIN_NAME || env.ADMIN_BOOTSTRAP_NAME || 'Super Admin',
    },
    {
      role: 'ADMIN', label: 'Admin', vars: 'ADMIN_ADMIN_EMAIL/ADMIN_ADMIN_PASSWORD',
      email: env.ADMIN_ADMIN_EMAIL, password: env.ADMIN_ADMIN_PASSWORD, name: env.ADMIN_ADMIN_NAME || 'Admin',
    },
  ];
}

export async function provisionAdmins(env: Env = process.env): Promise<ProvisionResult[]> {
  const results: ProvisionResult[] = [];
  for (const s of specs(env)) {
    if (!s.email && !s.password) {
      results.push({ role: s.role, outcome: 'skipped', message: `${s.label}: ${s.vars} not set - nothing to provision.` });
      continue;
    }
    const email = emailSchema.safeParse(s.email ?? '');
    const password = passwordSchema.safeParse(s.password ?? '');
    if (!email.success || !password.success) {
      results.push({ role: s.role, outcome: 'invalid', message: `${s.label}: ${!email.success ? 'email is missing or invalid' : `password rejected (${password.error?.issues[0]?.message})`} - account not created.` });
      continue;
    }
    const existing = await prisma.adminUser.findUnique({ where: { email: email.data }, select: { id: true } });
    if (existing) {
      results.push({ role: s.role, email: email.data, outcome: 'exists', message: `${s.label}: ${email.data} already exists - left unchanged.` });
      continue;
    }
    try {
      await prisma.adminUser.create({
        data: { email: email.data, name: s.name!.trim().slice(0, 120) || s.label, role: s.role, passwordHash: await hashPassword(password.data), mustChangePassword: true },
      });
      results.push({ role: s.role, email: email.data, outcome: 'created', message: `${s.label}: created ${email.data} (must change password at first sign-in).` });
    } catch (err) {
      // Another instance created it at the same moment.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        results.push({ role: s.role, email: email.data, outcome: 'exists', message: `${s.label}: ${email.data} already exists - left unchanged.` });
      } else throw err;
    }
  }
  return results;
}
