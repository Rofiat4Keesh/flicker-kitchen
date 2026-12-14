import Logo from './Logo';
import Link from 'next/link';
import CookieSettingsButton from './CookieSettingsButton';

const POLICY_LINKS: [string, string][] = [
  ['/policies/terms', 'Terms and conditions'],
  ['/policies/privacy', 'Privacy policy'],
  ['/policies/cookies', 'Cookie policy'],
  ['/policies/billing', 'Billing and payment'],
  ['/policies/shipping', 'Shipping and delivery'],
  ['/policies/returns', 'Returns and refunds'],
  ['/policies/order-processing', 'Order processing'],
  ['/policies/cancellation', 'Order cancellation'],
  ['/policies/warranty', 'Warranty and product care'],
  ['/policies/complaints', 'Complaints and disputes'],
  ['/policies/acceptable-use', 'Acceptable use'],
];

const link = 'hover:text-white focus:outline-none focus-visible:underline';

export default function SiteFooter() {
  return (
    <footer className="bg-[#0A2230] text-white">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:grid-cols-2 sm:px-6 lg:grid-cols-4 lg:px-8">
        <div><Link href="/" aria-label="Flicker Kitchen, home" className="inline-block rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-flicker-orange"><Logo /></Link></div>
        <div><h3 className="font-semibold">Explore</h3><ul className="mt-4 space-y-3 text-sm text-white/65"><li><Link href="/shop" className={link}>Shop all</Link></li><li><Link href="/#categories" className={link}>Categories</Link></li><li><Link href="/shop?new=1" className={link}>New arrivals</Link></li><li><Link href="/shop?deals=1" className={link}>Deals</Link></li><li><Link href="/policies" className={link}>All policies</Link></li></ul></div>
        <div><h3 className="font-semibold">Customer care</h3><ul className="mt-4 space-y-3 text-sm text-white/65"><li><Link href="/contact" className={link}>Contact us</Link></li><li><Link href="/track" className={link}>Track your order</Link></li><li><Link href="/account" className={link}>My account</Link></li><li><Link href="/policies/faq" className={link}>FAQs</Link></li><li><CookieSettingsButton className={`${link} text-left`} /></li></ul></div>
        <div><h3 className="font-semibold">Get in touch</h3><p className="mt-4 text-sm leading-7 text-white/65"><a href="mailto:contact@flickerkitchensyn.com" className={`${link} [overflow-wrap:anywhere]`}>contact@flickerkitchensyn.com</a><br/><a href="tel:+2349071291351" className={link}>+234 907 129 1351</a><br/>Kubwa, Abuja, Nigeria</p></div>
      </div>
      <div className="border-t border-white/10">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-6 sm:px-6 lg:flex-row lg:items-start lg:justify-between lg:gap-10 lg:px-8">
          <p className="shrink-0 text-center text-xs leading-6 text-white/50 lg:text-left">© {new Date().getFullYear()} FLICKER KITCHEN SYNERGY LTD. All rights reserved.</p>
          <nav aria-label="Policies" data-testid="footer-policies">
            <ul className="grid grid-cols-2 gap-x-6 gap-y-2 text-xs leading-6 text-white/60 sm:flex sm:flex-wrap sm:justify-center sm:gap-x-5 sm:gap-y-1 lg:justify-end">
              {POLICY_LINKS.map(([href, label]) => <li key={href}><Link href={href} className={link}>{label}</Link></li>)}
            </ul>
          </nav>
        </div>
      </div>
    </footer>
  );
}
