import { CURRENCY_META, type CurrencyCode } from '@flicker/db/currency';

export function formatMoney(amount: { toString(): string } | number | null | undefined, currency: CurrencyCode = 'NGN', opts: { whole?: boolean } = {}) {
  if (amount == null) return '—';
  const digits = opts.whole ? 0 : 2;
  return new Intl.NumberFormat(CURRENCY_META[currency].locale, { style: 'currency', currency, minimumFractionDigits: digits, maximumFractionDigits: digits }).format(Number(amount.toString()));
}

export function formatDate(d: Date | string | null | undefined, withTime = true) {
  if (!d) return '—';
  return new Intl.DateTimeFormat('en-GB', {
    dateStyle: 'medium',
    ...(withTime ? { timeStyle: 'short' } : {}),
    timeZone: 'Africa/Lagos',
  }).format(new Date(d));
}

export const STATUS_LABEL: Record<string, string> = {
  DRAFT: 'Draft', ACTIVE: 'Active', ARCHIVED: 'Archived',
  PENDING: 'Pending payment', PAID: 'Paid', PROCESSING: 'Processing', SHIPPED: 'Shipped', DELIVERED: 'Delivered', CANCELLED: 'Cancelled', REFUNDED: 'Refunded',
  UNPAID: 'Unpaid', SUCCESSFUL: 'Successful', FAILED: 'Failed',
  SUPER_ADMIN: 'Super Admin', ADMIN: 'Admin', PRODUCT_MANAGER: 'Product Manager', ORDER_MANAGER: 'Order Manager', FINANCE_MANAGER: 'Finance Manager', SUPPORT_STAFF: 'Support Staff',
};
