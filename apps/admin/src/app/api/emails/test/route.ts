import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@flicker/db';
import { sendTestEmail } from '@flicker/db/email';
import { readJson, withAdmin } from '@/lib/api';
import { recordAudit } from '@/server/audit';
import { ServiceError } from '@/server/errors';

const input = z.object({ to: z.string().trim().toLowerCase().email('Enter a valid email address.').max(254) });

/** Sends one test email now and reports the SMTP result (never the credentials). */
export const POST = withAdmin('settings:view', async ({ req, admin }) => {
  const { to } = input.parse(await readJson(req));
  const result = await sendTestEmail(to);
  await recordAudit(prisma, admin, { action: 'email.test', entityType: 'Email', entityId: null, summary: `Test email to ${to}: ${result.ok ? 'sent' : `failed (${result.error})`}.` });
  if (!result.ok) throw new ServiceError(502, `Test email not sent: ${result.error}`);
  return NextResponse.json({ data: { sent: true } });
});
