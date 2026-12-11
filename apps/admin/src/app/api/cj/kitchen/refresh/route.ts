import { NextResponse } from 'next/server';
import { withAdmin } from '@/lib/api';
import { refreshKitchenCandidates } from '@/server/cj-kitchen';

export const maxDuration = 300;

/** Looks for kitchen utensils in the chosen CJ categories and adds new ones to the review queue. Publishes nothing. */
export const POST = withAdmin('products:manage', async ({ admin }) => NextResponse.json({ data: await refreshKitchenCandidates(admin) }));
