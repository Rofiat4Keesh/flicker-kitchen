import { NextResponse } from 'next/server';
import { withAdmin } from '@/lib/api';

/** Who am I? Used right after sign-in to confirm the browser kept the session cookie. */
export const GET = withAdmin(null, async ({ admin }) =>
  NextResponse.json({ data: { id: admin.id, name: admin.name, email: admin.email, role: admin.role, mustChangePassword: admin.mustChangePassword } }),
{ allowPendingPasswordChange: true });
