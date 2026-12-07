import { NextResponse } from 'next/server';
import { readJson, withAdmin } from '@/lib/api';
import { recordAudit } from '@/server/audit';
import { prisma } from '@flicker/db';
import { adminUserUpdateInput } from '@/lib/validation';
import { getAdminUser, updateAdminUser } from '@/server/admin-users';

type P = { id: string };

export const GET = withAdmin<P>('adminUsers:manage', async ({ params }) => NextResponse.json({ data: await getAdminUser(params.id) }));

export const PATCH = withAdmin<P>('adminUsers:manage', async ({ req, admin, params }) => {
  const input = adminUserUpdateInput.parse(await readJson(req));
  const user = await updateAdminUser(admin, params.id, input);
  const changes = [input.name !== undefined && 'name', input.role !== undefined && `role → ${input.role}`, input.isActive !== undefined && (input.isActive ? 'activated' : 'deactivated')].filter(Boolean).join(', ');
  await recordAudit(prisma, admin, { action: 'adminUser.update', entityType: 'AdminUser', entityId: params.id, summary: `Updated admin account ${user.email}: ${changes || 'no changes'}.` });
  return NextResponse.json({ data: user });
});
