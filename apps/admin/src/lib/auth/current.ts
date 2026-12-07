import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { SESSION_COOKIE } from '../config';
import { can, type Permission } from './permissions';
import { getSessionAdmin, type SessionAdmin } from './session';

export async function getCurrentAdmin(): Promise<SessionAdmin | null> {
  const store = await cookies();
  return getSessionAdmin(store.get(SESSION_COOKIE)?.value);
}

/**
 * Server-side guard for every portal page. Redirects to the login page when signed out,
 * to the password-change page while a temporary password is in use, and to /forbidden when
 * the role lacks the permission.
 */
export async function requireAdmin(permission?: Permission): Promise<SessionAdmin> {
  const admin = await getCurrentAdmin();
  if (!admin) redirect('/login');
  if (admin.mustChangePassword) redirect('/change-password');
  if (permission && !can(admin.role, permission)) redirect('/forbidden');
  return admin;
}
