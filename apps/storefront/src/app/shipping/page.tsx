import Link from 'next/link';
import SiteFooter from '@/components/SiteFooter';
import SiteHeader from '@/components/SiteHeader';

export const metadata = { title: 'Shipping information | FLICKER' };

export default function Page() {
  return <>
    <SiteHeader />
    <main className="min-h-[60vh] bg-flicker-cream">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <p className="text-xs font-semibold uppercase tracking-[.2em] text-flicker-orange-deep">Customer care</p>
        <h1 className="mb-8 mt-2 text-4xl font-semibold text-flicker-indigo">Shipping information</h1>
        <div className="max-w-2xl space-y-4 rounded-2xl bg-white p-7 text-sm leading-7 text-stone-700 shadow-soft"><p>Our policy on delivery areas, delivery times and charges is being finalised and will be published here before online ordering opens.</p><p>In the meantime, please <Link href="/contact" className="font-semibold text-flicker-indigo underline">contact us</Link> and we’ll be happy to help.</p></div>
      </div>
    </main>
    <SiteFooter />
  </>;
}
