import { NextResponse } from 'next/server';
import { withAdmin } from '@/lib/api';
import { createCustomerResetLink } from '@/server/customers';

/** One-time customer password link (24 h) for support staff to send after verifying the customer. */
export const POST = withAdmin<{ id: string }>('customers:support', async ({ params, admin }) =>
  NextResponse.json({ data: await createCustomerResetLink(params.id, admin.id) }, { status: 201 }),
);
