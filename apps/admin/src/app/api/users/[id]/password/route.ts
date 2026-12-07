import { NextResponse } from 'next/server';
import { readJson, withAdmin } from '@/lib/api';
import { passwordResetInput } from '@/lib/validation';
import { resetAdminPassword } from '@/server/admin-users';

/** Owner sets a new password for another admin; all of that admin's sessions are signed out. */
export const POST = withAdmin<{ id: string }>('adminUsers:manage', async ({ req, params }) => {
  const { password } = passwordResetInput.parse(await readJson(req));
  await resetAdminPassword(params.id, password);
  return NextResponse.json({ data: { updated: true } });
});
