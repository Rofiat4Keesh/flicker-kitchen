import { NextResponse } from 'next/server';
import { z } from 'zod';
import { readJson, withAdmin } from '@/lib/api';
import { approveSuggestion, rejectSuggestion } from '@/server/variant-suggestions';

const text = (max: number) => z.string().trim().max(max);
const input = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('approve'),
    title: text(200).min(1, 'Give the grouped product a name.'),
    parentProductId: text(64).min(1),
    optionNames: z.array(text(40).min(1, 'Option names cannot be empty.')).min(1).max(3),
    proposal: z.array(z.object({ productId: text(64).min(1), options: z.record(z.string(), text(60)) })).min(2, 'Keep at least two listings in the group.').max(100),
    note: text(500).nullable().optional(),
  }),
  z.object({ action: z.literal('reject'), note: text(500).nullable().optional() }),
]);

/** Approve (group the listings as variants of one product) or reject a variant grouping suggestion. */
export const POST = withAdmin<{ id: string }>('products:manage', async ({ req, params, admin }) => {
  const body = input.parse(await readJson(req));
  const data = body.action === 'approve' ? await approveSuggestion(params.id, body, admin) : await rejectSuggestion(params.id, body.note, admin);
  return NextResponse.json({ data });
});
