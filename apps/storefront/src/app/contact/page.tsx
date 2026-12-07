import Link from 'next/link';
import SiteFooter from '@/components/SiteFooter';
import SiteHeader from '@/components/SiteHeader';

export const metadata = { title: 'Contact us | FLICKER' };

export default function Page() {
  return <>
    <SiteHeader />
    <main id="main" className="min-h-[60vh] bg-flicker-cream">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <p className="text-xs font-semibold uppercase tracking-[.2em] text-flicker-orange-deep">Customer care</p>
        <h1 className="mb-8 mt-2 text-4xl font-semibold text-flicker-indigo">Contact us</h1>
        <div className="max-w-2xl space-y-4 rounded-2xl bg-white p-7 text-sm leading-7 text-stone-700 shadow-soft"><p>We’d love to hear from you. For product questions or to place an order, reach us at:</p><ul className="space-y-1"><li>Email: <a className="font-semibold text-flicker-indigo underline" href="mailto:contact@flickerkitchensyn.com">contact@flickerkitchensyn.com</a></li><li>Phone: <a className="font-semibold text-flicker-indigo underline" href="tel:+2349071291351">+234 907 129 1351</a></li><li>House 6 A Close, Rock Face Estate, Arab Road, Kubwa, Abuja, Nigeria</li></ul><p><Link href="/shop" className="font-semibold text-flicker-indigo">← Back to the shop</Link></p></div>
      </div>
    </main>
    <SiteFooter />
  </>;
}
