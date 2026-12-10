import { prisma, type Prisma } from '@flicker/db';
import { createCustomerResetToken, emailCustomerResetLink } from '@flicker/db/email';
import { smtpStatus } from '@flicker/db/smtp';
import { notFound, ServiceError } from './errors';

export const CUSTOMERS_PAGE_SIZE = 25;

/** Customer fields the Admin Portal may see. The password hash is never selected. */
export const customerPublic = {
  id: true, email: true, firstName: true, lastName: true, phone: true, isActive: true, lastLoginAt: true, createdAt: true, updatedAt: true,
} as const;

/** Adds `registered` (has an account) without ever exposing the password hash. */
async function registeredIds(ids: string[]) {
  if (!ids.length) return new Set<string>();
  const rows = await prisma.customer.findMany({ where: { id: { in: ids }, passwordHash: { not: null } }, select: { id: true } });
  return new Set(rows.map((r) => r.id));
}

export async function listCustomers(q: { q?: string | null; page: number }) {
  const where: Prisma.CustomerWhereInput = q.q
    ? {
        OR: [
          { email: { contains: q.q, mode: 'insensitive' } },
          { firstName: { contains: q.q, mode: 'insensitive' } },
          { lastName: { contains: q.q, mode: 'insensitive' } },
          { phone: { contains: q.q } },
        ],
      }
    : {};
  const [total, rows] = await Promise.all([
    prisma.customer.count({ where }),
    prisma.customer.findMany({
      where,
      select: { ...customerPublic, _count: { select: { orders: true } } },
      orderBy: { createdAt: 'desc' },
      skip: (q.page - 1) * CUSTOMERS_PAGE_SIZE,
      take: CUSTOMERS_PAGE_SIZE,
    }),
  ]);
  const reg = await registeredIds(rows.map((r) => r.id));
  const items = rows.map((r) => ({ ...r, registered: reg.has(r.id) }));
  return { total, items, page: q.page, pageCount: Math.max(1, Math.ceil(total / CUSTOMERS_PAGE_SIZE)) };
}

export async function getCustomer(id: string) {
  const customer = await prisma.customer.findUnique({
    where: { id },
    select: {
      ...customerPublic,
      orders: { orderBy: { createdAt: 'desc' }, take: 100 },
      addresses: { orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] },
      _count: { select: { wishlist: true, sessions: true } },
    },
  });
  if (!customer) throw notFound('Customer');
  const registered = (await registeredIds([id])).has(id);
  return { ...customer, registered };
}

/**
 * Creates a one-time password link for a customer who contacted support (automatic reset emails are not
 * configured yet). Valid for 24 hours; any older unused links are invalidated. Only the hash is stored.
 */
export async function createCustomerResetLink(id: string, adminId: string) {
  const c = await prisma.customer.findUnique({ where: { id }, select: { id: true, isActive: true } });
  if (!c) throw notFound('Customer');
  if (!c.isActive) throw new ServiceError(409, 'This customer account is deactivated.');
  const { path, expiresAt } = await createCustomerResetToken(id, adminId);
  return { path, expiresAt };
}

/** Emails the customer a one-time password link (requires SMTP). */
export async function emailCustomerResetLinkByAdmin(id: string, adminId: string) {
  const c = await prisma.customer.findUnique({ where: { id }, select: { id: true, isActive: true, passwordHash: true } });
  if (!c) throw notFound('Customer');
  if (!c.isActive) throw new ServiceError(409, 'This customer account is deactivated.');
  if (!smtpStatus().enabled) throw new ServiceError(409, 'Email delivery is not configured. Create a link and send it yourself instead.');
  if (!c.passwordHash) throw new ServiceError(409, 'This customer has no account password (guest checkout only).');
  if (!(await emailCustomerResetLink(id, adminId))) throw new ServiceError(502, 'The email could not be queued.');
}
