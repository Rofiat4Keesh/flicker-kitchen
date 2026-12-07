import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Badge, EmptyState, PageHeader, TableWrap } from '@/components/ui';
import { requireAdmin } from '@/lib/auth/current';
import { formatDate, formatMoney } from '@/lib/format';
import { getCustomer } from '@/server/customers';
import { ServiceError } from '@/server/errors';

export const metadata = { title: 'Customer' };

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin('customers:view');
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
