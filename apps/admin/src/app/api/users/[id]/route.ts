import { NextResponse } from 'next/server';
import { readJson, withAdmin } from '@/lib/api';
import { adminUserUpdateInput } from '@/lib/validation';
import { getAdminUser, updateAdminUser } from '@/server/admin-users';

type P = { id: string };

export const GET = withAdmin<P>('adminUsers:manage', async ({ params }) => NextResponse.json({ data: await getAdminUser(params.id) }));

export const PATCH = withAdmin<P>('adminUsers:manage', async ({ req, admin, params }) => {
  const input = adminUserUpdateInput.parse(await readJson(req));
  return NextResponse.json({ data: await updateAdminUser(admin.id, params.id, input) });
});
