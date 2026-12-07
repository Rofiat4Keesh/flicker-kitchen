import { NextResponse } from 'next/server';
import { readJson, withAdmin } from '@/lib/api';
import { recordAudit } from '@/server/audit';
import { prisma } from '@flicker/db';
import { passwordResetInput } from '@/lib/validation';
import { resetAdminPassword } from '@/server/admin-users';

/** Sets a temporary password for another admin; all of that admin's sessions are signed out. */
export const POST = withAdmin<{ id: string }>('adminUsers:manage', async ({ req, admin, params }) => {
  const { password } = passwordResetInput.parse(await readJson(req));
  await resetAdminPassword(admin, params.id, password);
  await recordAudit(prisma, admin, { action: 'adminUser.resetPassword', entityType: 'AdminUser', entityId: params.id, summary: 'Set a temporary password for an admin account and signed out its sessions.' });
  return NextResponse.json({ data: { updated: true } });
});
