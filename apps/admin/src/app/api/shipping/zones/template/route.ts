import { NextResponse } from 'next/server';
import { withAdmin } from '@/lib/api';
import { createStandardZones } from '@/server/shipping';

/** Creates the six geopolitical zones (inactive, no fees, no estimate). Existing names are skipped. */
export const POST = withAdmin('shipping:manage', async ({ admin }) => {
  return NextResponse.json({ data: await createStandardZones(admin) }, { status: 201 });
});
