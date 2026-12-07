import Logo from './Logo';
import Link from 'next/link';

export default function SiteFooter() {
  return (
    <footer className="bg-[#0A2230] text-white">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:grid-cols-2 sm:px-6 lg:grid-cols-4 lg:px-8">
        <div><Logo tone="light" /><p className="mt-5 max-w-xs text-sm leading-6 text-white/65">Smarter kitchen &amp; home essentials for everyday living.</p></div>
        <div><h3 className="font-semibold">Explore</h3><ul className="mt-4 space-y-3 text-sm text-white/65"><li><Link href="/shop" className="hover:text-white">Shop all</Link></li><li><Link href="/#categories" className="hover:text-white">Categories</Link></li><li><Link href="/shop?new=1" className="hover:text-white">New arrivals</Link></li><li><Link href="/#offers" className="hover:text-white">Offers</Link></li></ul></div>
        <div><h3 className="font-semibold">Customer care</h3><ul className="mt-4 space-y-3 text-sm text-white/65"><li><Link href="/contact" className="hover:text-white">Contact us</Link></li><li><Link href="/track" className="hover:text-white">Track your order</Link></li><li><Link href="/account" className="hover:text-white">My account</Link></li><li><Link href="/shipping" className="hover:text-white">Shipping information</Link></li><li><Link href="/returns" className="hover:text-white">Returns & refunds</Link></li><li><Link href="/faq" className="hover:text-white">FAQs</Link></li></ul></div>
        <div><h3 className="font-semibold">Get in touch</h3><p className="mt-4 text-sm leading-7 text-white/65"><a href="mailto:contact@flickerkitchensyn.com" className="hover:text-white">contact@flickerkitchensyn.com</a><br/><a href="tel:+2349071291351" className="hover:text-white">+234 907 129 1351</a><br/>Kubwa, Abuja, Nigeria</p></div>
      </div>
      <div className="border-t border-white/10 px-4 py-5 text-center text-xs text-white/50">© {new Date().getFullYear()} FLICKER KITCHEN SYNERGY LTD. All rights reserved.</div>
    </footer>
  );
}
