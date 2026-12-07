import { NextResponse } from 'next/server';
import { getCustomer } from '@/lib/customer-auth';

export const dynamic = 'force-dynamic';

/** Signed-in customer (or null). Never returns admin data. */
export async function GET() {
  const c = await getCustomer();
  return NextResponse.json({ data: c ? { id: c.id, email: c.email, firstName: c.firstName, lastName: c.lastName, phone: c.phone } : null });
}
