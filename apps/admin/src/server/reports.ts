import { prisma, type Prisma } from '@flicker/db';
import type { CurrencyCode } from '@flicker/db/currency';
import { countryName } from '@flicker/db/countries';

/**
 * Sales reports from real orders in the shared database. Days are calendar days in Lagos time.
 * Amounts are grouped per currency and never converted. "Placed" excludes cancelled orders and
 * includes unpaid ones (live payments are disabled); "paid" counts only a successful payment.
 */
export type ReportRange = { from: string; to: string };

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** Lagos is UTC+1 all year (no daylight saving). */
const LAGOS_OFFSET_MS = 60 * 60 * 1000;

export function lagosDay(d: Date) {
  return new Date(d.getTime() + LAGOS_OFFSET_MS).toISOString().slice(0, 10);
}

/** Validates a from/to pair (YYYY-MM-DD). Defaults to the last 30 days; at most 366 days. */
export function parseRange(sp: { from?: string | null; to?: string | null }): ReportRange {
  const today = lagosDay(new Date());
  let to = sp.to && DAY.test(sp.to) && !Number.isNaN(Date.parse(sp.to)) ? sp.to : today;
  if (to > today) to = today;
  const defFrom = lagosDay(new Date(Date.parse(to) - 29 * 86400_000));
  let from = sp.from && DAY.test(sp.from) && !Number.isNaN(Date.parse(sp.from)) ? sp.from : defFrom;
  if (from > to) from = to;
  if (Date.parse(to) - Date.parse(from) > 365 * 86400_000) from = lagosDay(new Date(Date.parse(to) - 365 * 86400_000));
  return { from, to };
}

/** UTC instants for the start of `from` and the end of `to` in Lagos. */
export function rangeBounds(r: ReportRange) {
  const start = new Date(Date.parse(`${r.from}T00:00:00Z`) - LAGOS_OFFSET_MS);
  const end = new Date(Date.parse(`${r.to}T00:00:00Z`) + 86400_000 - LAGOS_OFFSET_MS);
  return { start, end };
}

type Money = { currency: CurrencyCode; count: number; total: number };
const num = (v: unknown) => Number(String(v ?? 0));

export async function getSalesReport(r: ReportRange) {
  const { start, end } = rangeBounds(r);
  const inRange: Prisma.OrderWhereInput = { createdAt: { gte: start, lt: end } };
  const placedWhere: Prisma.OrderWhereInput = { ...inRange, status: { not: 'CANCELLED' } };
  const [placed, paid, byStatus, byPayment, daily, categories, regions, top] = await Promise.all([
    prisma.order.groupBy({ by: ['currency'], where: placedWhere, _count: { _all: true }, _sum: { total: true, shippingAmount: true } }),
    prisma.order.groupBy({ by: ['currency'], where: { ...inRange, paymentStatus: 'SUCCESSFUL' }, _count: { _all: true }, _sum: { total: true } }),
    prisma.order.groupBy({ by: ['status'], where: inRange, _count: { _all: true } }),
    prisma.order.groupBy({ by: ['paymentStatus'], where: inRange, _count: { _all: true } }),
    prisma.$queryRaw<{ day: string; currency: CurrencyCode; orders: bigint; total: unknown }[]>`
      SELECT to_char(("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Africa/Lagos', 'YYYY-MM-DD') AS day,
             currency::text AS currency, COUNT(*)::bigint AS orders, SUM(total) AS total
      FROM "Order" WHERE "createdAt" >= ${start} AND "createdAt" < ${end} AND status <> 'CANCELLED'
      GROUP BY 1, 2 ORDER BY 1 DESC, 2`,
    prisma.$queryRaw<{ category: string | null; currency: CurrencyCode; units: bigint; total: unknown }[]>`
      SELECT c.name AS category, o.currency::text AS currency, SUM(i.quantity)::bigint AS units, SUM(i."lineTotal") AS total
      FROM "OrderItem" i JOIN "Order" o ON o.id = i."orderId"
      LEFT JOIN "Product" p ON p.id = i."productId" LEFT JOIN "Category" c ON c.id = p."categoryId"
      WHERE o."createdAt" >= ${start} AND o."createdAt" < ${end} AND o.status <> 'CANCELLED'
      GROUP BY 1, 2 ORDER BY 3 DESC`,
    prisma.$queryRaw<{ country: string | null; state: string | null; orders: bigint }[]>`
      SELECT COALESCE("shippingCountry", 'NG') AS country,
             CASE WHEN COALESCE("shippingCountry", 'NG') = 'NG' THEN NULLIF("shippingAddress"->>'state', '') ELSE NULL END AS state,
             COUNT(*)::bigint AS orders
      FROM "Order" WHERE "createdAt" >= ${start} AND "createdAt" < ${end} AND status <> 'CANCELLED'
      GROUP BY 1, 2 ORDER BY 3 DESC LIMIT 15`,
    prisma.orderItem.groupBy({ by: ['productId', 'productName'], where: { order: placedWhere }, _sum: { quantity: true, lineTotal: true }, orderBy: { _sum: { quantity: 'desc' } }, take: 10 }),
  ]);
  const money = (rows: { currency: CurrencyCode; _count: { _all: number }; _sum: { total: unknown } }[]): Money[] =>
    rows.map((x) => ({ currency: x.currency, count: x._count._all, total: num(x._sum.total) }));
  return {
    range: r,
    placed: money(placed),
    shippingCharged: placed.map((x) => ({ currency: x.currency, total: num(x._sum.shippingAmount) })),
    paid: money(paid),
    byStatus: Object.fromEntries(byStatus.map((b) => [b.status, b._count._all])) as Record<string, number>,
    byPayment: Object.fromEntries(byPayment.map((b) => [b.paymentStatus, b._count._all])) as Record<string, number>,
    daily: daily.map((d) => ({ day: d.day, currency: d.currency, orders: Number(d.orders), total: num(d.total) })),
    categories: categories.map((c) => ({ category: c.category ?? 'Uncategorised', currency: c.currency, units: Number(c.units), total: num(c.total) })),
    regions: regions.map((x) => ({ label: x.country === 'NG' ? (x.state ?? 'Nigeria (state not given)') 
      : countryName(x.country), orders: Number(x.orders) })),
    topProducts: top.map((t) => ({ productId: t.productId, name: t.productName, units: t._sum.quantity ?? 0, value: num(t._sum.lineTotal) })),
  };
}

const csvCell = (v: unknown) => {
  const s = v == null ? '' : String(v);
  // Neutralise spreadsheet formulas and quote every cell.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
};

/** One row per order in the range. No names, emails, phone numbers or street addresses. */
export async function salesCsv(r: ReportRange) {
  const { start, end } = rangeBounds(r);
  const orders = await prisma.order.findMany({
    where: { createdAt: { gte: start, lt: end } },
    orderBy: { createdAt: 'asc' },
    take: 20000,
    select: { orderNumber: true, createdAt: true, status: true, paymentStatus: true, paymentTestMode: true, currency: true, subtotal: true, shippingAmount: true, discountAmount: true, total: true, shippingCountry: true, shippingAddress: true, deliveryOption: true, _count: { select: { items: true } } },
  });
  const header = ['Order', 'Placed (Lagos)', 'Status', 'Payment', 'Test payment', 'Currency', 'Subtotal', 'Shipping', 'Discount', 'Total', 'Lines', 'Country', 'State', 'Delivery'];
  const lines = orders.map((o) => {
    const addr = (o.shippingAddress ?? {}) as { state?: string };
    const placedAt = new Date(o.createdAt.getTime() + LAGOS_OFFSET_MS).toISOString().slice(0, 16).replace('T', ' ');
    return [o.orderNumber, placedAt, o.status, o.paymentStatus, o.paymentTestMode ? 'yes' : 'no', o.currency, String(o.subtotal), String(o.shippingAmount), String(o.discountAmount), String(o.total), o._count.items, o.shippingCountry ?? 'NG', addr.state ?? '', o.deliveryOption ?? ''].map(csvCell).join(',');
  });
  return [header.map(csvCell).join(','), ...lines].join('\r\n') + '\r\n';
}
