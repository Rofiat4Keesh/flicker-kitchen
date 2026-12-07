import CheckoutForm from '@/components/CheckoutForm';
import PageShell from '@/components/PageShell';
import { getCustomer } from '@/lib/customer-auth';
import { prisma } from '@/lib/prisma';

export const metadata = { title: 'Checkout | FLICKER', robots: { index: false } };
export const dynamic = 'force-dynamic';

export default async function CheckoutPage() {
  const me = await getCustomer();
  const addresses = me ? await prisma.customerAddress.findMany({ where: { customerId: me.id }, orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] }) : [];
  return (
    <PageShell eyebrow="Secure checkout" title="Checkout" intro="Place your order now and our team will confirm the delivery fee and payment with you. Nothing is charged online.">
      <CheckoutForm
        me={me ? { email: me.email, firstName: me.firstName, lastName: me.lastName, phone: me.phone } : null}
        addresses={addresses.map((a) => ({ id: a.id, label: a.label, isDefault: a.isDefault, fullName: a.fullName, phone: a.phone, line1: a.line1, line2: a.line2 ?? '', city: a.city, state: a.state, postalCode: a.postalCode ?? '' }))}
      />
    </PageShell>
  );
}
