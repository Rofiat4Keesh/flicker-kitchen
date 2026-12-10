import Link from 'next/link';
import { notFound } from 'next/navigation';
import CustomerResetLink from '@/components/CustomerResetLink';
import { Badge, EmptyState, PageHeader, TableWrap } from '@/components/ui';
import { can } from '@/lib/auth/permissions';
import { requireAdmin } from '@/lib/auth/current';
import { formatDate, formatMoney } from '@/lib/format';
import { getCustomer } from '@/server/customers';
import { ServiceError } from '@/server/errors';
import { smtpStatus } from '@flicker/db/smtp';

export const metadata = { title: 'Customer' };

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin('customers:view');
  const { id } = await params;
  const c = await getCustomer(id).catch((e) => {
    if (e instanceof ServiceError && e.status === 404) notFound();
    throw e;
  });
  return (
    <>
      <p className="mb-2 text-sm"><Link href="/customers" className="fk-link">← Customers</Link></p>
      <PageHeader title={[c.firstName, c.lastName].filter(Boolean).join(' ') || c.email} description={`Customer since ${formatDate(c.createdAt, false)}`} />
      <div className="grid gap-6 xl:grid-cols-3">
        <section className="fk-card space-y-2 text-sm" aria-labelledby="contact">
          <h2 id="contact" className="text-lg font-semibold text-flicker-indigo">Contact</h2>
          <p>{c.email}</p>
          <p className="text-stone-600">{c.phone ?? 'No phone number'}</p>
          <p className="text-stone-600">{c.registered ? `Registered account${c.lastLoginAt ? ` · last sign-in ${formatDate(c.lastLoginAt)}` : ''}` : 'Guest (no account)'}{!c.isActive && ' · deactivated'}</p>
          <p className="text-stone-600">Wishlist items: {c._count.wishlist}</p>
          <h3 className="pt-3 font-semibold text-flicker-indigo">Saved addresses</h3>
          {c.addresses.length === 0 ? <p className="text-stone-500">None</p> : c.addresses.map((a) => (
            <p key={a.id} className="rounded-lg bg-flicker-cream p-2 text-xs leading-5">{a.label && <strong>{a.label}{a.isDefault && ' (default)'}: </strong>}{a.fullName}, {a.phone}<br />{a.line1}{a.line2 ? `, ${a.line2}` : ''}, {a.city}, {a.state}</p>
          ))}
          {c.registered && can(admin.role, 'customers:support') && (<><h3 className="pt-3 font-semibold text-flicker-indigo">Password help</h3><CustomerResetLink customerId={c.id} emailEnabled={smtpStatus().enabled} /></>)}
        </section>
        <section className="xl:col-span-2" aria-labelledby="orders">
          <h2 id="orders" className="mb-3 text-lg font-semibold text-flicker-indigo">Orders ({c.orders.length})</h2>
          {c.orders.length === 0 ? <EmptyState title="No orders yet" /> : (
            <TableWrap caption="Customer orders">
              <thead><tr><th scope="col">Order</th><th scope="col">Status</th><th scope="col">Payment</th><th scope="col" className="text-right">Total</th><th scope="col">Placed</th></tr></thead>
              <tbody className="divide-y divide-stone-100">
                {c.orders.map((o) => (
                  <tr key={o.id}>
                    <td><Link className="fk-link" href={`/orders/${o.id}`}>{o.orderNumber}</Link></td>
                    <td><Badge value={o.status} /></td>
                    <td><Badge value={o.paymentStatus} /></td>
                    <td className="text-right tabular-nums">{formatMoney(o.total, o.currency)}</td>
                    <td className="whitespace-nowrap text-stone-600">{formatDate(o.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          )}
        </section>
      </div>
    </>
  );
}
