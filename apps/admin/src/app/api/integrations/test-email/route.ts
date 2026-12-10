import { NextResponse } from 'next/server';
import { prisma } from '@flicker/db';
import { sendTestEmail } from '@flicker/db/email';
import { readJson, withAdmin } from '@/lib/api';
import { testEmailInput } from '@/lib/credential-validation';
import { recordAudit } from '@/server/audit';
import { ServiceError } from '@/server/errors';

/**
 * Delivery test from API & Integrations: sends one real email with the settings currently in use (the same
 * sender used for order emails) and reports the SMTP result. Never returns credentials.
 */
export const POST = withAdmin('integrations:manage', async ({ req, admin }) => {
  const { to } = testEmailInput.parse(await readJson(req));
  const result = await sendTestEmail(to);
  await recordAudit(prisma, admin, { action: 'email.test', entityType: 'Email', entityId: null, summary: `Test email to ${to} from API & Integrations: ${result.ok ? 'sent' : `failed (${result.error})`}.` });
  if (!result.ok) throw new ServiceError(502, `Test email not sent: ${result.error}`);
  return NextResponse.json({ data: { sent: true } });
});
