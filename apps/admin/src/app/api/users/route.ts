import { NextResponse } from 'next/server';
import { readJson, withAdmin } from '@/lib/api';
import { recordAudit } from '@/server/audit';
import { prisma } from '@flicker/db';
import { adminUserCreateInput } from '@/lib/validation';
import { createAdminUser, listAdminUsers } from '@/server/admin-users';

export const GET = withAdmin('adminUsers:manage', async () => NextResponse.json({ data: await listAdminUsers() }));

export const POST = withAdmin('adminUsers:manage', async ({ req, admin }) => {
  const input = adminUserCreateInput.parse(await readJson(req));
  const user = await createAdminUser(admin, input);
  await recordAudit(prisma, admin, { action: 'adminUser.create', entityType: 'AdminUser', entityId: user.id, summary: `Created admin account ${input.email} with role ${input.role} (temporary password, must be changed at first sign-in).` });
  return NextResponse.json({ data: user }, { status: 201 });
});
