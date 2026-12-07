import { NextResponse } from 'next/server';
import { readJson, withAdmin } from '@/lib/api';
import { changeOwnPasswordInput } from '@/lib/validation';
import { changeOwnPassword } from '@/server/admin-users';

/** Any signed-in admin can change their own password. */
export const POST = withAdmin(null, async ({ req, admin }) => {
  const { currentPassword, newPassword } = changeOwnPasswordInput.parse(await readJson(req));
  await changeOwnPassword(admin.id, admin.sessionId, currentPassword, newPassword);
  return NextResponse.json({ data: { updated: true } });
}, { allowPendingPasswordChange: true });
