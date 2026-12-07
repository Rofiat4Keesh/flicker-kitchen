import Link from 'next/link';
import { redirect } from 'next/navigation';
import { PasswordForm, ProfileForm, SignOutButton } from '@/components/AccountForms';
import PageShell from '@/components/PageShell';
import { getCustomer } from '@/lib/customer-auth';
import { listCustomerOrders } from '@/lib/orders';
import { formatPrice } from '@/lib/products';

export const metadata = { title: 'My account | FLICKER', robots: { index: false } };
export const dynamic = 'force-dynamic';

const LABEL: Record<string, string> = { PENDING: 'Pending payment', PAID: 'Paid', PROCESSING: 'Being prepared', SHIPPED: 'On its way', DELIVERED: 'Delivered', CANCELLED: 'Cancelled', REFUNDED: 'Refunded' };

export default async function AccountPage() {
  const me = await getCustomer();
  if (!me) redirect('/account/login');
  const orders = await listCustomerOrders(me.id);
  return (
    <PageShell eyebrow="My account" title={`Hello, ${me.firstName ?? 'there'}`} intro={me.email}>
      <div className="grid gap-8 lg:grid-cols-[1fr_380px]">
        <section className="rounded-2xl bg-white p-6 shadow-soft" aria-labelledby="orders">
          <h2 id="orders" className="text-lg font-bold text-flicker-indigo">My orders</h2>
          {orders.length === 0 ? (
            <p className="mt-3 text-sm text-stone-600">You have not placed any orders yet. <Link href="/shop" className="font-semibold text-flicker-indigo underline">Start shopping</Link>.</p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="min-w-full text-sm">
                <caption className="sr-only">Your orders</caption>
                <thead><tr className="text-left text-xs uppercase tracking-wider text-stone-500"><th scope="col" className="py-2">Order</th><th scope="col">Date</th><th scope="col">Status</th><th scope="col" className="text-right">Total</th></tr></thead>
                <tbody className="divide-y divide-stone-100">
                  {orders.map((o) => (
                    <tr key={o.id}>
                      <td className="py-3"><Link href={`/order/${o.orderNumber}`} className="font-semibold text-flicker-indigo underline">{o.orderNumber}</Link><div className="text-xs text-stone-500">{o._count.items} item(s)</div></td>
                      <td>{new Intl.DateTimeFormat('en-NG', { dateStyle: 'medium', timeZone: 'Africa/Lagos' }).format(o.createdAt)}</td>
                      <td>{LABEL[o.status] ?? o.status}</td>
                      <td className="text-right font-semibold">{formatPrice(Number(o.total.toString()), o.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="mt-6 flex flex-wrap gap-3 border-t border-stone-100 pt-5 text-sm">
            <Link href="/account/addresses" className="font-semibold text-flicker-indigo underline">Saved addresses</Link>
            <Link href="/wishlist" className="font-semibold text-flicker-indigo underline">Wishlist</Link>
            <Link href="/track" className="font-semibold text-flicker-indigo underline">Track an order</Link>
          </div>
        </section>
        <div className="space-y-6">
          <section className="rounded-2xl bg-white p-6 shadow-soft" aria-labelledby="profile"><h2 id="profile" className="mb-4 text-lg font-bold text-flicker-indigo">Profile</h2><ProfileForm initial={{ firstName: me.firstName ?? '', lastName: me.lastName ?? '', phone: me.phone ?? '' }} /></section>
          <section className="rounded-2xl bg-white p-6 shadow-soft" aria-labelledby="pw"><h2 id="pw" className="mb-4 text-lg font-bold text-flicker-indigo">Password</h2><PasswordForm /></section>
          <SignOutButton />
        </div>
      </div>
    </PageShell>
  );
}
