export function formatMoney(amount: { toString(): string } | number | null | undefined, currency: 'NGN' | 'USD' = 'NGN') {
  if (amount == null) return '—';
  return new Intl.NumberFormat(currency === 'NGN' ? 'en-NG' : 'en-US', { style: 'currency', currency, minimumFractionDigits: 2 }).format(Number(amount.toString()));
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
  PENDING: 'Pending', PAID: 'Paid', PROCESSING: 'Processing', SHIPPED: 'Shipped', DELIVERED: 'Delivered', CANCELLED: 'Cancelled', REFUNDED: 'Refunded',
  UNPAID: 'Unpaid', SUCCESSFUL: 'Successful', FAILED: 'Failed',
  OWNER: 'Owner', STAFF: 'Staff',
};
