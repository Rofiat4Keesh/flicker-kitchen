import { NextResponse } from 'next/server';
import { withAdmin } from '@/lib/api';
import { applyApprovedNigeriaZones } from '@/server/shipping';

/** Applies the approved seven Nigerian zones, fees and estimates (other active domestic zones are switched off, not deleted). */
export const POST = withAdmin('shipping:manage', async ({ admin }) => NextResponse.json({ data: await applyApprovedNigeriaZones(admin) }));
