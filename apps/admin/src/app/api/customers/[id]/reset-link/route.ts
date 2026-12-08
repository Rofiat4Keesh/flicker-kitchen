import { NextResponse } from 'next/server';
import { prisma } from '@flicker/db';
import { withAdmin } from '@/lib/api';
import { recordAudit } from '@/server/audit';
import { createCustomerResetLink } from '@/server/customers';

/** One-time customer password link (24 h) for support staff to send after verifying the customer. */
export const POST = withAdmin<{ id: string }>('customers:support', async ({ params, admin }) => {
  const link = await createCustomerResetLink(params.id, admin.id);
  // The link itself is never written to the audit log.
  await recordAudit(prisma, admin, { action: 'customer.resetLink', entityType: 'Customer', entityId: params.id, summary: 'Created a one-time password link for a customer (valid 24 hours).' });
  return NextResponse.json({ data: link }, { status: 201 });
});
