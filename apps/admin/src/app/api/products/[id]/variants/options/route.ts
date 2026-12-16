import { NextResponse } from 'next/server';
import { readJson, withAdmin } from '@/lib/api';
import { variantOptionsInput } from '@/lib/validation';
import { setOptionNames } from '@/server/variants';

type P = { id: string };

/** Turns options on for a product (it becomes its first variant), or renames / adds / removes options. */
export const PUT = withAdmin<P>('products:manage', async ({ req, params, admin }) => {
  const input = variantOptionsInput.parse(await readJson(req));
  return NextResponse.json({ data: await setOptionNames(params.id, input.optionNames, input.options, admin) });
});
