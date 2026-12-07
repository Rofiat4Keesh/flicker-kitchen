import Link from 'next/link';
import OrderView from '@/components/OrderView';
import PageShell from '@/components/PageShell';
import { getCustomer } from '@/lib/customer-auth';
import { findOrderForViewer, toOrderView } from '@/lib/orders';

export const metadata = { title: 'Your order | FLICKER', robots: { index: false } };
export const dynamic = 'force-dynamic';

export default async function OrderPage({ params, searchParams }: { params: Promise<{ orderNumber: string }>; searchParams: Promise<{ t?: string }> }) {
  const { orderNumber } = await params;
  const { t } = await searchParams;
  const order = await findOrderForViewer(decodeURIComponent(orderNumber).toUpperCase(), await getCustomer(), t);
  if (!order) {
    return (
      <PageShell title="Order not found" narrow intro="This order link is not valid, or you need to sign in to the account that placed it.">
        <div className="flex flex-wrap gap-3"><Link href="/track" className="rounded-full bg-flicker-orange px-6 py-3 text-sm font-semibold text-flicker-indigo">Track with order number and email</Link><Link href="/account/login" className="rounded-full border border-stone-300 bg-white px-6 py-3 text-sm font-semibold text-flicker-indigo">Sign in</Link></div>
      </PageShell>
    );
  }
  return (
    <PageShell eyebrow={t ? 'Thank you!' : 'Order details'} title={t ? 'Your order has been received' : `Order ${order.orderNumber}`} intro={t ? <>Keep your order number <strong>{order.orderNumber}</strong>. You can check progress any time on the <Link href="/track" className="font-semibold underline">order tracking</Link> page with your email address.</> : undefined}>
      <OrderView order={toOrderView(order)} />
    </PageShell>
  );
}
