import { z } from 'zod';
import { MAX_QTY_PER_LINE } from './cart';

export const CUSTOMER_PASSWORD_MIN = 10;

export const email = z.string().trim().toLowerCase().max(254).pipe(z.email('Enter a valid email address.'));
const password = z.string().min(CUSTOMER_PASSWORD_MIN, `Use at least ${CUSTOMER_PASSWORD_MIN} characters.`).max(200);
const name = z.string().trim().min(1, 'Required').max(80);
// Nigerian and international numbers: digits, spaces, +, -, brackets; 7–20 characters.
const phone = z.string().trim().regex(/^\+?[0-9 ()-]{7,20}$/, 'Enter a valid phone number.');
const optional = (max: number) => z.string().trim().max(max).optional().transform((v) => (v ? v : undefined));

export const registerInput = z.object({ firstName: name, lastName: name, email, password, phone: phone.optional().or(z.literal('').transform(() => undefined)) });
export const loginInput = z.object({ email, password: z.string().min(1, 'Required').max(200) });
export const profileInput = z.object({ firstName: name, lastName: name, phone: phone.optional().or(z.literal('').transform(() => undefined)) });
export const changePasswordInput = z.object({ currentPassword: z.string().min(1, 'Required').max(200), newPassword: password });
export const resetPasswordInput = z.object({ token: z.string().min(20).max(200), password });

export { NIGERIAN_STATES } from '@flicker/db/shipping';
import { canonicalState, NIGERIAN_STATES } from '@flicker/db/shipping';
import { countryName, HOME_COUNTRY, toCountryCode } from '@flicker/db/countries';


/**
 * Delivery address. `country` accepts an ISO code (NG, GB, …) or a country name and is stored as the
 * English country name. Nigerian addresses need one of the 36 states or the FCT; other countries take a
 * free-text state / region and usually a postal code.
 */
const addressShape = {
  label: optional(40),
  fullName: z.string().trim().min(2, 'Required').max(120),
  phone,
  line1: z.string().trim().min(3, 'Required').max(200),
  line2: optional(200),
  city: z.string().trim().min(2, 'Required').max(80),
  state: z.string().trim().max(80).optional().default(''),
  country: z.string().trim().max(60).optional().default(HOME_COUNTRY),
  postalCode: optional(20),
  isDefault: z.boolean().optional(),
};

type RawAddress = { state: string; country: string };
function checkAddress(a: RawAddress, ctx: z.RefinementCtx) {
  const code = toCountryCode(a.country);
  if (!code) ctx.addIssue({ code: 'custom', path: ['country'], message: 'Choose a country.' });
  else if (code === HOME_COUNTRY && !canonicalState(a.state)) ctx.addIssue({ code: 'custom', path: ['state'], message: 'Choose a state.' });
}
// Stores the English country name and, for Nigeria, the official state spelling (e.g. "FCT" → "Federal Capital Territory").
const withCountryName = <T extends RawAddress>(a: T) => {
  const code = toCountryCode(a.country);
  return { ...a, state: code === HOME_COUNTRY ? canonicalState(a.state) ?? a.state : a.state, country: countryName(code) };
};

export const addressInput = z.object(addressShape).superRefine(checkAddress).transform(withCountryName);
const { label: _label, isDefault: _isDefault, ...checkoutShape } = addressShape;
const checkoutAddress = z.object(checkoutShape).superRefine(checkAddress).transform(withCountryName);

export const checkoutInput = z.object({
  idempotencyKey: z.string().trim().min(16).max(80).regex(/^[A-Za-z0-9-]+$/),
  displayCurrency: z.enum(['NGN', 'USD', 'GBP', 'EUR']).optional(),
  email,
  firstName: name,
  lastName: name,
  phone,
  address: checkoutAddress,
  deliveryOption: z.enum(['STANDARD', 'EXPRESS']).optional().default('STANDARD'),
  preferredCourier: optional(80),
  saveAddress: z.boolean().optional(),
  note: optional(500),
  acceptTerms: z.literal(true, 'Please confirm you have read the terms.'),
  items: z.array(z.object({ productId: z.string().trim().min(1).max(64), variantId: z.string().trim().min(1).max(64).nullable().optional(), quantity: z.coerce.number().int().min(1).max(MAX_QTY_PER_LINE) })).min(1, 'Your cart is empty.').max(50),
});

export const trackInput = z.object({ orderNumber: z.string().trim().toUpperCase().min(6).max(40), email });
export const wishlistInput = z.object({ productIds: z.array(z.string().trim().min(1).max(64)).max(200) });

export const reviewInput = z.object({
  productId: z.string().trim().min(1).max(64),
  rating: z.coerce.number().int('Choose a whole number of stars.').min(1, 'Choose 1 to 5 stars.').max(5, 'Choose 1 to 5 stars.'),
  title: z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? undefined : v), z.string().trim().max(120).optional()),
  body: z.string().trim().min(10, 'Tell us a little more (at least 10 characters).').max(2000),
});
