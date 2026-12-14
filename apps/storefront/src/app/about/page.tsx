import Link from 'next/link';
import PageShell from '@/components/PageShell';

export const metadata = { title: 'About us | FLICKER', alternates: { canonical: '/about' } };

const POINTS: [string, string][] = [
  ['What we sell', 'Stylish, practical and affordable kitchen and home essentials: cookware, appliances, dining and storage for modern homes.'],
  ['Where we deliver', 'Across Nigeria and to other countries. The delivery fee is shown at checkout, or confirmed by our team before you pay.'],
  ['How we handle orders', 'Every order is confirmed with you, and you can follow its progress with your order number on the Track your order page.'],
];

export default function AboutPage() {
  return (
    <PageShell eyebrow="Our story" title="About us" intro="FLICKER KITCHEN SYNERGY LTD brings smarter kitchen and home essentials for everyday living.">
      <div className="grid gap-4 md:grid-cols-3">
        {POINTS.map(([title, text]) => (
          <section key={title} className="rounded-2xl bg-white p-6 shadow-soft">
            <h2 className="text-base font-semibold text-flicker-indigo">{title}</h2>
            <p className="mt-2 text-sm leading-6 text-stone-700">{text}</p>
          </section>
        ))}
      </div>
      <div className="mt-6 max-w-2xl space-y-3 rounded-2xl bg-white p-7 text-sm leading-7 text-stone-700 shadow-soft">
        <h2 className="text-base font-semibold text-flicker-indigo">Talk to us</h2>
        <p>We are based in Kubwa, Abuja, Nigeria. For product questions or help with an order, email <a className="font-semibold text-flicker-indigo underline" href="mailto:contact@flickerkitchensyn.com">contact@flickerkitchensyn.com</a> or call <a className="font-semibold text-flicker-indigo underline" href="tel:+2349071291351">+234 907 129 1351</a>.</p>
        <p className="flex flex-wrap gap-x-5 gap-y-1"><Link href="/shop" className="font-semibold text-flicker-indigo">Shop now →</Link><Link href="/contact" className="font-semibold text-flicker-indigo">Contact us →</Link><Link href="/policies" className="font-semibold text-flicker-indigo">Our policies →</Link></p>
      </div>
    </PageShell>
  );
}
