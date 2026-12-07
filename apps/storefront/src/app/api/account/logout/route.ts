import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { cookieOptions, CUSTOMER_COOKIE, revokeCustomerSession } from '@/lib/customer-auth';
import { isSecureRequest, route } from '@/lib/http';

export const POST = route(async (req) => {
  await revokeCustomerSession((await cookies()).get(CUSTOMER_COOKIE)?.value);
  const res = NextResponse.json({ data: { signedOut: true } });
  res.cookies.set(CUSTOMER_COOKIE, '', { ...cookieOptions(new Date(0), isSecureRequest(req)), maxAge: 0 });
  return res;
});
