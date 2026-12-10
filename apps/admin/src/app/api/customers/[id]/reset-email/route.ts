import { NextResponse } from 'next/server';
import { prisma } from '@flicker/db';
import { withAdmin } from '@/lib/api';
import { recordAudit } from '@/server/audit';
import { emailCustomerResetLinkByAdmin } from '@/server/customers';

/** Emails a one-time password link (24 h) to the customer's address on file. The link is never shown or logged. */
export const POST = withAdmin<{ id: string }>('customers:support', async ({ params, admin }) => {
  await emailCustomerResetLinkByAdmin(params.id, admin.id);
  await recordAudit(prisma, admin, { action: 'customer.resetEmail', entityType: 'Customer', entityId: params.id, summary: 'Emailed a one-time password link to the customer (valid 24 hours).' });
  return NextResponse.json({ data: { sent: true } }, { status: 201 });
});
