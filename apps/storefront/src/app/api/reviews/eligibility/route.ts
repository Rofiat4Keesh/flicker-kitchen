import { NextResponse } from 'next/server';
import { getCustomer } from '@/lib/customer-auth';
import { jsonError, route } from '@/lib/http';
import { reviewEligibility } from '@/lib/reviews';

export const dynamic = 'force-dynamic';

export const GET = route(async (req) => {
  const productId = new URL(req.url).searchParams.get('productId') ?? '';
  if (!/^[\w-]{1,64}$/.test(productId)) return jsonError(400, 'Invalid product.');
  return NextResponse.json({ data: await reviewEligibility(await getCustomer(), productId) }, { headers: { 'Cache-Control': 'no-store' } });
});
