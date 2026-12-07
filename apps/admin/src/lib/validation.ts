/** Input validation for every Admin API (zod). Shared by route handlers and tests. */
import { z } from 'zod';
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from './auth/password';

const emptyToNull = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? null : v);

/** Optional free text: trims, turns "" into null, enforces a max length. */
export const optionalText = (max: number) => z.preprocess(emptyToNull, z.string().trim().max(max).nullable().optional());

export const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, 'Required')
  .max(200)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, numbers and single hyphens only.');

export function slugify(input: string): string {
  return input
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 200);
}

// Matches the database column Decimal(12, 2): up to 10 whole digits and 2 decimals.
const money = z
  .union([z.string(), z.number()])
  .transform((v) => String(v).trim().replace(/,/g, ''))
  .pipe(z.string().regex(/^\d{1,10}(\.\d{1,2})?$/, 'Enter an amount like 12500 or 12500.50.'));

const optionalMoney = z.preprocess(emptyToNull, money.nullable().optional());

export const emailSchema = z.string().trim().toLowerCase().max(254).pipe(z.email('Enter a valid email address.'));
export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Use at least ${PASSWORD_MIN_LENGTH} characters.`)
  .max(PASSWORD_MAX_LENGTH);

const id = z.string().trim().min(1).max(64);

export const productInput = z
  .object({
    name: z.string().trim().min(1, 'Required').max(200),
    slug: z.preprocess(emptyToNull, slugSchema.nullable().optional()),
    shortDescription: optionalText(500),
    description: optionalText(10000),
    sku: optionalText(64),
    priceAmount: money,
    priceCurrency: z.enum(['NGN', 'USD']).default('NGN'),
    compareAtAmount: optionalMoney,
    status: z.enum(['DRAFT', 'ACTIVE', 'ARCHIVED']).default('DRAFT'),
    isFeatured: z.boolean().default(false),
    isNewArrival: z.boolean().default(false),
    stockQuantity: z.coerce.number().int('Whole numbers only.').min(0).max(1_000_000).default(0),
    supplierName: optionalText(200),
    supplierSku: optionalText(100),
    categoryId: z.preprocess(emptyToNull, id.nullable().optional()),
  })
  .superRefine((v, ctx) => {
    if (v.compareAtAmount != null && Number(v.compareAtAmount) <= Number(v.priceAmount)) {
      ctx.addIssue({ code: 'custom', path: ['compareAtAmount'], message: 'Compare-at price must be higher than the price.' });
    }
  });
export type ProductInput = z.infer<typeof productInput>;

export const productListQuery = z.object({
  q: optionalText(200),
  status: z.preprocess(emptyToNull, z.enum(['DRAFT', 'ACTIVE', 'ARCHIVED']).nullable().optional()),
  categoryId: z.preprocess(emptyToNull, id.nullable().optional()),
  page: z.coerce.number().int().min(1).max(10_000).catch(1).default(1),
});

export const categoryInput = z.object({
  name: z.string().trim().min(1, 'Required').max(120),
  slug: z.preprocess(emptyToNull, slugSchema.nullable().optional()),
  description: optionalText(2000),
  imageUrl: z.preprocess(
    emptyToNull,
    z
      .string()
      .trim()
      .max(500)
      .refine((v) => v.startsWith('/uploads/') || /^https:\/\/[^\s]+$/.test(v), 'Use an https:// address or an /uploads/ path.')
      .nullable()
      .optional(),
  ),
  isActive: z.boolean().default(true),
});

export const stockAdjustInput = z.object({
  mode: z.enum(['increment', 'decrement', 'set']),
  quantity: z.coerce.number().int('Whole numbers only.').min(0).max(1_000_000),
  note: z.string().trim().max(300).optional(),
});

export const orderStatusInput = z.object({
  status: z.enum(['PENDING', 'PAID', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'REFUNDED']),
  carrier: z.string().trim().max(80).optional(),
  trackingNumber: z.string().trim().max(80).optional(),
  note: z.string().trim().max(1000).optional(),
});

export const orderNoteInput = z.object({ message: z.string().trim().min(1, 'Required').max(1000) });

export const orderListQuery = z.object({
  q: optionalText(200),
  status: z.preprocess(emptyToNull, z.enum(['PENDING', 'PAID', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'REFUNDED']).nullable().optional()),
  paymentStatus: z.preprocess(emptyToNull, z.enum(['UNPAID', 'PENDING', 'SUCCESSFUL', 'FAILED', 'REFUNDED']).nullable().optional()),
  from: z.preprocess(emptyToNull, z.iso.date().nullable().optional()),
  to: z.preprocess(emptyToNull, z.iso.date().nullable().optional()),
  page: z.coerce.number().int().min(1).max(10_000).catch(1).default(1),
});

export const loginInput = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Required').max(PASSWORD_MAX_LENGTH),
});

export const ADMIN_ROLES = ['SUPER_ADMIN', 'ADMIN', 'PRODUCT_MANAGER', 'ORDER_MANAGER', 'FINANCE_MANAGER', 'SUPPORT_STAFF'] as const;

export const adminUserCreateInput = z.object({
  email: emailSchema,
  name: z.string().trim().min(1, 'Required').max(120),
  role: z.enum(ADMIN_ROLES),
  password: passwordSchema,
});

export const adminUserUpdateInput = z.object({
  name: z.string().trim().min(1, 'Required').max(120).optional(),
  role: z.enum(ADMIN_ROLES).optional(),
  isActive: z.boolean().optional(),
});

export const passwordResetInput = z.object({ password: passwordSchema });

export const changeOwnPasswordInput = z.object({
  currentPassword: z.string().min(1, 'Required').max(PASSWORD_MAX_LENGTH),
  newPassword: passwordSchema,
});

export const imageReorderInput = z.object({ imageIds: z.array(id).min(1).max(100) });
export const imageUpdateInput = z.object({ alt: optionalText(300) });

// --- Policies and cookie settings ---------------------------------------------------------------

const optionalDate = z.preprocess(
  emptyToNull,
  z.union([z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the date picker (YYYY-MM-DD).'), z.null()]).optional(),
);

export const policyCreateInput = z.object({
  title: z.string().trim().min(3, 'Use at least 3 characters.').max(120),
  slug: slugSchema.refine((s) => s.length <= 60, 'Use at most 60 characters.'),
});

export const policyDraftInput = z.object({
  title: z.string().trim().min(3, 'Use at least 3 characters.').max(120),
  body: z.string().trim().min(20, 'The policy text is too short.').max(100_000),
  changeNote: optionalText(500),
  effectiveDate: optionalDate,
});

export const newDraftInput = z.object({ fromRevisionId: z.string().min(1).max(64).optional() });

const cookieText = z.string().trim().min(10, 'Use at least 10 characters.').max(1000);
export const cookieSettingsInput = z.object({
  bannerText: cookieText,
  necessaryText: cookieText,
  functionalText: cookieText,
  analyticsText: cookieText,
  marketingText: cookieText,
  consentDurationDays: z.coerce.number().int('Whole days only.').min(30, 'At least 30 days.').max(395, 'At most 395 days (13 months).'),
  materialChange: z.boolean().default(false),
  changeNote: optionalText(500),
});

// --- Currency -----------------------------------------------------------------------------------

export const exchangeRateInput = z.object({
  rate: z
    .union([z.string(), z.number()])
    .transform((v) => String(v).trim().replace(/,/g, ''))
    .pipe(z.string().regex(/^\d{1,7}(\.\d{1,6})?$/, 'Enter the number of naira for 1 US dollar, e.g. 1530.25.'))
    .refine((v) => Number(v) > 0, 'The rate must be greater than zero.'),
  source: z.string().trim().min(3, 'Say where the rate comes from (e.g. the bank or official source).').max(200),
  observedAt: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the date picker (YYYY-MM-DD).')
    .refine((d) => new Date(`${d}T00:00:00Z`).getTime() <= Date.now(), 'The date cannot be in the future.'),
  note: optionalText(500),
});

export const currencySettingInput = z.object({ usdDisplayEnabled: z.boolean() });

export const reviewModerationInput = z.object({ status: z.enum(['APPROVED', 'REJECTED']), note: optionalText(500) });
