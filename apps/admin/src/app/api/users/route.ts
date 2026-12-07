import { NextResponse } from 'next/server';
import { readJson, withAdmin } from '@/lib/api';
import { adminUserCreateInput } from '@/lib/validation';
import { createAdminUser, listAdminUsers } from '@/server/admin-users';

export const GET = withAdmin('adminUsers:manage', async () => NextResponse.json({ data: await listAdminUsers() }));

export const POST = withAdmin('adminUsers:manage', async ({ req, admin }) => {
  const input = adminUserCreateInput.parse(await readJson(req));
  return NextResponse.json({ data: await createAdminUser(admin, input) }, { status: 201 });
});
