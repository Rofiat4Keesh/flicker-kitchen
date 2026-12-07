import { NextResponse } from 'next/server';
import { readJson, withAdmin } from '@/lib/api';
import { orderNoteInput } from '@/lib/validation';
import { addOrderNote } from '@/server/orders';

/** Internal order note (not visible to the customer). Anyone who can view orders can add notes. */
export const POST = withAdmin<{ id: string }>('orders:view', async ({ req, params, admin }) => {
  const { message } = orderNoteInput.parse(await readJson(req));
  return NextResponse.json({ data: await addOrderNote(params.id, message, admin) }, { status: 201 });
});
