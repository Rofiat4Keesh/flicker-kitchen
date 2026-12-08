import { countryCodeByName } from '@flicker/db/countries';
import CheckoutForm from '@/components/CheckoutForm';
import PageShell from '@/components/PageShell';
import { getCustomer } from '@/lib/customer-auth';
import { prisma } from '@/lib/prisma';
import { checkoutCountries, CUSTOMS_NOTE, internationalCouriers } from '@/lib/shipping';

export const metadata = { title: 'Checkout | FLICKER', robots: { index: false } };
export const dynamic = 'force-dynamic';

export default async function CheckoutPage() {
  const me = await getCustomer();
  const [addresses, countries, couriers] = await Promise.all([
    me ? prisma.customerAddress.findMany({ where: { customerId: me.id }, orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] }) : [],
    checkoutCountries(),
    internationalCouriers(),
  ]);
  const allowed = new Set(countries.map((c) => c.code));
  return (
    <PageShell eyebrow="Secure checkout" title="Checkout" intro="Place your order now and our team will confirm availability and payment with you. Nothing is charged online.">
      <CheckoutForm
        me={me ? { email: me.email, firstName: me.firstName, lastName: me.lastName, phone: me.phone } : null}
        countries={countries}
        couriers={couriers.map((c) => c.name)}
        customsNote={CUSTOMS_NOTE}
        addresses={addresses
          .map((a) => ({ id: a.id, label: a.label, isDefault: a.isDefault, fullName: a.fullName, phone: a.phone, line1: a.line1, line2: a.line2 ?? '', city: a.city, state: a.state, postalCode: a.postalCode ?? '', country: countryCodeByName(a.country) ?? 'NG' }))
          .filter((a) => allowed.has(a.country))}
      />
    </PageShell>
  );
}
