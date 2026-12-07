import SiteFooter from '@/components/SiteFooter';
import SiteHeader from '@/components/SiteHeader';
import WishlistView from '@/components/WishlistView';
export const metadata = { title: 'Wishlist | FLICKER' };

export default function Page() {
  return <>
    <SiteHeader />
    <main className="min-h-[60vh] bg-flicker-ivory">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <p className="text-xs font-semibold uppercase tracking-[.2em] text-flicker-terracotta">Saved for later</p>
        <h1 className="mb-8 mt-2 text-4xl font-semibold text-flicker-green">Wishlist</h1>
        <WishlistView />
      </div>
    </main>
    <SiteFooter />
  </>;
}
