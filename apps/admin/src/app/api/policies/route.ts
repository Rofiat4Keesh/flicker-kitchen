import { NextResponse } from 'next/server';
import { readJson, withAdmin } from '@/lib/api';
import { policyCreateInput } from '@/lib/validation';
import { createPolicy, listPolicies } from '@/server/policies';

export const GET = withAdmin('policies:manage', async () => NextResponse.json({ data: await listPolicies() }));

export const POST = withAdmin('policies:manage', async ({ req, admin }) => {
  const input = policyCreateInput.parse(await readJson(req));
  return NextResponse.json({ data: await createPolicy(input, admin) }, { status: 201 });
});
