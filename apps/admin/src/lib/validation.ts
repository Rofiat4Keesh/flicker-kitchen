/** Input validation for every Admin API (zod). Shared by route handlers and tests. */
import { z } from 'zod';
import { NIGERIAN_STATES } from '@flicker/db/shipping';
import { isCountryCode } from '@flicker/db/countries';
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

/** Optional positive measurement (weight in kg or a dimension in cm); "" clears it. */
const measure = (label: string, max: number, decimals: number) =>
  z.preprocess(
    (v) => (typeof v === 'string' ? (v.trim() === '' ? null : v.trim().replace(/,/g, '.')) : v),
    z
      .union([z.string(), z.number()])
      .transform((v) => String(v))
      .pipe(z.string().regex(new RegExp(`^\\d{1,7}(\\.\\d{1,${decimals}})?$`), `Enter the ${label} as a number, e.g. 1.5.`))
      .refine((v) => Number(v) > 0 && Number(v) <= max, `The ${label} must be more than 0 and at most ${max}.`)
      .nullable()
      .optional(),
  );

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
    // Dropshipping and customs: omitted = unchanged; "" = cleared.
    supplierId: z.preprocess(emptyToNull, id.nullable().optional()),
    dispatchLocationId: z.preprocess(emptyToNull, id.nullable().optional()),
    hsCode: z.preprocess(emptyToNull, z.string().trim().regex(/^[0-9.]{4,14}$/, 'Use the HS code digits, e.g. 7323.93.').nullable().optional()),
    originCountry: z.preprocess(emptyToNull, z.string().trim().toUpperCase().refine(isCountryCode, 'Unknown country.').nullable().optional()),
    categoryId: z.preprocess(emptyToNull, id.nullable().optional()),
    // Shipping: omitted = unchanged; "" or null = cleared.
    weightKg: measure('weight', 1000, 3),
    lengthCm: measure('length', 1000, 1),
    widthCm: measure('width', 1000, 1),
    heightCm: measure('height', 1000, 1),
  })
  .superRefine((v, ctx) => {
    const dims = [v.lengthCm, v.widthCm, v.heightCm];
    if (dims.some((d) => d != null) && dims.some((d) => d == null)) {
      for (const [k, d] of [['lengthCm', v.lengthCm], ['widthCm', v.widthCm], ['heightCm', v.heightCm]] as const) if (d == null) ctx.addIssue({ code: 'custom', path: [k], message: 'Enter all three dimensions, or none.' });
    }
    if (v.compareAtAmount != null && Number(v.compareAtAmount) <= Number(v.priceAmount)) {
      ctx.addIssue({ code: 'custom', path: ['compareAtAmount'], message: 'Compare-at price must be higher than the price.' });
    }
  });
export type ProductInput = z.infer<typeof productInput>;

// ---------------------------------------------------------------------------
// Product variants
// ---------------------------------------------------------------------------

const optionName = z.string().trim().min(1, 'Enter an option name.').max(40, 'At most 40 characters.');
const optionValues = z.record(z.string().trim().max(40), z.string().trim().min(1, 'Enter a value.').max(60, 'At most 60 characters.'));

/** One variant: its option values plus its own SKU, supplier mapping, price, stock, weight, size and photo. */
export const variantInput = z
  .object({
    options: optionValues,
    sku: optionalText(64),
    priceAmount: money,
    compareAtAmount: optionalMoney,
    stockQuantity: z.coerce.number().int('Whole numbers only.').min(0).max(1_000_000).default(0),
    weightKg: measure('weight', 1000, 3),
    lengthCm: measure('length', 1000, 1),
    widthCm: measure('width', 1000, 1),
    heightCm: measure('height', 1000, 1),
    imageId: z.preprocess(emptyToNull, id.nullable().optional()),
    supplierSku: optionalText(100),
    supplierVariantId: optionalText(64),
    isActive: z.boolean().default(true),
  })
  .superRefine((v, ctx) => {
    if (v.compareAtAmount != null && Number(v.compareAtAmount) <= Number(v.priceAmount)) ctx.addIssue({ code: 'custom', path: ['compareAtAmount'], message: 'Compare-at price must be higher than the price.' });
    const dims = [v.lengthCm, v.widthCm, v.heightCm];
    if (dims.some((d) => d != null) && dims.some((d) => d == null)) ctx.addIssue({ code: 'custom', path: ['lengthCm'], message: 'Enter all three dimensions, or none.' });
  });
export type VariantInput = z.infer<typeof variantInput>;

/**
 * Option names of a product (1–3, e.g. Colour, Size). For a product without variants, `options` are the
 * values of the product as it is now: it becomes the first variant, keeping its SKU, CJ mapping, price,
 * stock, weight and photo.
 */
export const variantOptionsInput = z.object({
  optionNames: z.array(optionName).min(1, 'Add at least one option, for example Colour or Size.').max(3, 'At most 3 options.'),
  options: optionValues.optional(),
});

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
  /** Required for a product with variants: which variant's stock to change. */
  variantId: z.preprocess(emptyToNull, z.string().trim().min(1).max(64).nullable().optional()),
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
  currency: z.enum(['USD', 'GBP', 'EUR'], 'Choose a currency.').default('USD'),
  rate: z
    .union([z.string(), z.number()])
    .transform((v) => String(v).trim().replace(/,/g, ''))
    .pipe(z.string().regex(/^\d{1,7}(\.\d{1,6})?$/, 'Enter the number of naira for 1 unit of the currency, e.g. 1530.25.'))
    .refine((v) => Number(v) > 0, 'The rate must be greater than zero.'),
  source: z.string().trim().min(3, 'Say where the rate comes from (e.g. the bank or official source).').max(200),
  observedAt: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the date picker (YYYY-MM-DD).')
    .refine((d) => new Date(`${d}T00:00:00Z`).getTime() <= Date.now(), 'The date cannot be in the future.'),
  note: optionalText(500),
});

const foreign = z.enum(['USD', 'GBP', 'EUR']);
export const currencySettingInput = z
  .object({
    /** Older clients: turns US dollar display on or off. */
    usdDisplayEnabled: z.boolean().optional(),
    enabled: z.array(foreign).max(3).optional(),
    useManual: z.object({ USD: z.boolean().optional(), GBP: z.boolean().optional(), EUR: z.boolean().optional() }).optional(),
    autoEnabled: z.boolean().optional(),
    autoMaxAgeHours: z.coerce.number().int().min(1, 'At least 1 hour.').max(168, 'At most 168 hours (7 days).').optional(),
  })
  .transform(({ usdDisplayEnabled, enabled, useManual, ...rest }) => ({
    ...rest,
    enabled: enabled ? [...new Set(enabled)] : undefined,
    useManual: useManual ? (Object.fromEntries(Object.entries(useManual).filter(([, v]) => typeof v === 'boolean')) as Partial<Record<'USD' | 'GBP' | 'EUR', boolean>>) : undefined,
    usdDisplayEnabled,
  }));

export const reviewModerationInput = z.object({ status: z.enum(['APPROVED', 'REJECTED']), note: optionalText(500) });

// --- Shipping zones -------------------------------------------------------------------------------

export const shippingZoneInput = z
  .object({
    name: z.string().trim().min(2, 'Required').max(80),
    description: optionalText(500),
    kind: z.enum(['DOMESTIC', 'INTERNATIONAL']).default('DOMESTIC'),
    states: z.array(z.enum(NIGERIAN_STATES, 'Unknown state.')).max(37).default([]),
    countries: z.array(z.string().trim().toUpperCase().refine((c) => isCountryCode(c) && c !== 'NG', 'Unknown country.')).max(250).default([]),
    /** International only: the zone covers every country not listed in another active zone. */
    allOtherCountries: z.boolean().default(false),
    rateMode: z.enum(['PER_KG', 'WEIGHT_BANDS']).default('PER_KG'),
    estimate: optionalText(120),
    baseFee: optionalMoney,
    perKgFee: optionalMoney,
    includedKg: z.preprocess((v) => (v === '' || v == null ? '0' : v), z.union([z.string(), z.number()]).transform((v) => String(v).trim()).pipe(z.string().regex(/^\d{1,6}(\.\d{1,3})?$/, 'Enter a weight in kg, e.g. 2 or 0.5.'))),
    volumetricDivisor: z.coerce.number().int('Whole numbers only.').min(1000, 'Use a divisor between 1000 and 10000 (5000 is common for couriers).').max(10000, 'Use a divisor between 1000 and 10000.').default(5000),
    expressEnabled: z.boolean().default(false),
    expressBaseFee: optionalMoney,
    expressEstimate: optionalText(120),
    isActive: z.boolean().default(true),
    sortOrder: z.coerce.number().int().min(0).max(10000).default(0),
  })
  .superRefine((v, ctx) => {
    if (v.kind === 'DOMESTIC' && v.states.length === 0) ctx.addIssue({ code: 'custom', path: ['states'], message: 'Choose at least one state.' });
    if (v.kind === 'INTERNATIONAL' && !v.allOtherCountries && v.countries.length === 0) ctx.addIssue({ code: 'custom', path: ['countries'], message: 'Choose at least one country.' });
    if (v.expressEnabled && v.expressBaseFee == null) ctx.addIssue({ code: 'custom', path: ['expressBaseFee'], message: 'Enter the confirmed express fee before switching express on.' });
  })
  .transform((v) => ({ ...v, states: v.kind === 'DOMESTIC' ? [...new Set(v.states)] : [], countries: v.kind === 'INTERNATIONAL' && !v.allOtherCountries ? [...new Set(v.countries)] : [], allOtherCountries: v.kind === 'INTERNATIONAL' && v.allOtherCountries }));
export type ShippingZoneInput = z.infer<typeof shippingZoneInput>;

// ---------------------------------------------------------------------------
// Shipping settings, couriers, suppliers, dispatch locations, shipments and quotations
// ---------------------------------------------------------------------------

const positiveNumber = (label: string, max: number) => z.coerce.number({ error: `Enter ${label}.` }).positive(`${label[0].toUpperCase()}${label.slice(1)} must be above zero.`).max(max);

export const shippingSettingsInput = z.object({
  bands: z.array(z.object({ upToKg: positiveNumber('a weight', 10000), multiplier: positiveNumber('a multiplier', 100) })).min(1, 'Add at least one band.').max(12),
  international: z.object({
    enabled: z.boolean(),
    countries: z.array(z.string().trim().toUpperCase().refine((c) => isCountryCode(c) && c !== 'NG', 'Unknown country.')).max(250).default([]),
  }),
});
export type ShippingSettingsInput = z.infer<typeof shippingSettingsInput>;

const httpsTemplate = z.preprocess(emptyToNull, z.string().trim().max(300).refine((v) => /^https:\/\/[^\s]+$/.test(v), 'Use an https:// address.').refine((v) => v.includes('{tracking}'), 'Include {tracking} where the tracking number goes.').nullable().optional());

export const courierInput = z.object({
  name: z.string().trim().min(2, 'Required').max(80),
  scope: z.enum(['DOMESTIC', 'INTERNATIONAL', 'BOTH']).default('DOMESTIC'),
  trackingUrlTemplate: httpsTemplate,
  notes: optionalText(500),
  isActive: z.boolean().default(true),
});
export type CourierInput = z.infer<typeof courierInput>;

export const supplierInput = z.object({
  name: z.string().trim().min(2, 'Required').max(120),
  contactName: optionalText(120),
  email: z.preprocess(emptyToNull, z.string().trim().toLowerCase().max(254).pipe(z.email('Enter a valid email address.')).nullable().optional()),
  phone: z.preprocess(emptyToNull, z.string().trim().regex(/^\+?[0-9 ()-]{7,20}$/, 'Enter a valid phone number.').nullable().optional()),
  notes: optionalText(1000),
  isActive: z.boolean().default(true),
});
export type SupplierInput = z.infer<typeof supplierInput>;

export const dispatchLocationInput = z.object({
  name: z.string().trim().min(2, 'Required').max(120),
  supplierId: z.preprocess(emptyToNull, z.string().trim().max(64).nullable().optional()),
  address: optionalText(300),
  city: z.string().trim().min(2, 'Required').max(80),
  state: optionalText(80),
  country: z.string().trim().toUpperCase().refine(isCountryCode, 'Unknown country.').default('NG'),
  isActive: z.boolean().default(true),
});
export type DispatchLocationInput = z.infer<typeof dispatchLocationInput>;

const optionalId = z.preprocess(emptyToNull, z.string().trim().max(64).nullable().optional());

export const shipmentCreateInput = z.object({
  items: z.array(z.object({ orderItemId: z.string().trim().min(1).max(64), quantity: z.coerce.number().int().min(1).max(10000) })).min(1, 'Choose at least one item.').max(100),
  supplierId: optionalId,
  dispatchLocationId: optionalId,
  courierId: optionalId,
  carrierName: optionalText(80),
  trackingNumber: optionalText(80),
  packageCount: z.coerce.number().int().min(1).max(100).default(1),
  weightKg: z.preprocess(emptyToNull, z.coerce.number().positive().max(100000).nullable().optional()),
  note: optionalText(500),
});
export type ShipmentCreateInput = z.infer<typeof shipmentCreateInput>;

export const SHIPMENT_STATUSES = ['PENDING', 'PACKED', 'SHIPPED', 'DELIVERED', 'RETURNED', 'CANCELLED'] as const;
export const shipmentUpdateInput = z.object({
  status: z.enum(SHIPMENT_STATUSES).optional(),
  courierId: optionalId,
  carrierName: optionalText(80),
  trackingNumber: optionalText(80),
  packageCount: z.coerce.number().int().min(1).max(100).optional(),
  note: optionalText(500),
});
export type ShipmentUpdateInput = z.infer<typeof shipmentUpdateInput>;

export const shippingQuoteInput = z.object({
  amount: money,
  note: optionalText(300),
});
