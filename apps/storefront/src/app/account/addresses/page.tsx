import Link from 'next/link';
import { redirect } from 'next/navigation';
import AddressBook from '@/components/AddressBook';
import { countryCodeByName } from '@flicker/db/countries';
import { checkoutCountries } from '@/lib/shipping';
import PageShell from '@/components/PageShell';
import { getCustomer } from '@/lib/customer-auth';
import { prisma } from '@/lib/prisma';

export const metadata = { title: 'Saved addresses | FLICKER', robots: { index: false } };
export const dynamic = 'force-dynamic';

export default async function AddressesPage() {
  const me = await getCustomer();
  if (!me) redirect('/account/login?next=/account/addresses');
  const addresses = await prisma.customerAddress.findMany({ where: { customerId: me.id }, orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] });
  return (
    <PageShell eyebrow="My account" title="Saved addresses" intro={<Link href="/account" className="font-semibold text-flicker-indigo underline">← Back to my account</Link>}>
      <AddressBook countries={await checkoutCountries()} addresses={addresses.map((a) => ({ ...a, line2: a.line2 ?? '', postalCode: a.postalCode ?? '', country: countryCodeByName(a.country) ?? 'NG', countryName: a.country }))} />
    </PageShell>
  );
}
