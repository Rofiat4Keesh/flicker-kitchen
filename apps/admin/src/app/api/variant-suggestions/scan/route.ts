import { NextResponse } from 'next/server';
import { withAdmin } from '@/lib/api';
import { scanVariantSuggestions } from '@/server/variant-suggestions';

/** Looks for listings that are options of one product and adds suggestions for review. Changes no product. */
export const POST = withAdmin('products:manage', async ({ admin }) => NextResponse.json({ data: await scanVariantSuggestions(admin) }));
