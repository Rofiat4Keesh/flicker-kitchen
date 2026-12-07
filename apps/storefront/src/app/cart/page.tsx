import SiteFooter from '@/components/SiteFooter';
import SiteHeader from '@/components/SiteHeader';
import CartView from '@/components/CartView';
export const metadata = { title: 'Your cart | FLICKER' };

export default function Page() {
  return <>
    <SiteHeader />
    <main id="main" className="min-h-[60vh] bg-flicker-cream">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <p className="text-xs font-semibold uppercase tracking-[.2em] text-flicker-orange-deep">Shopping bag</p>
        <h1 className="mb-8 mt-2 text-4xl font-semibold text-flicker-indigo">Your cart</h1>
        <CartView />
      </div>
    </main>
    <SiteFooter />
  </>;
}
