import type { Metadata } from 'next';
import './globals.css';
import { SITE_URL } from '@/lib/site';
import { CartProvider } from '@/components/CartProvider';
import CookieConsent from '@/components/CookieConsent';
import { CurrencyProvider } from '@/components/CurrencyProvider';
import { inter, manrope } from '@/fonts';
// Every page shows live data from the shared database (header categories, products, policies).
// Rendering per request means nothing is frozen at build time, when the database may be empty or
// unreachable (for example during a Coolify build).
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'FLICKER | Smarter Kitchen & Home Essentials for Everyday Living',
  description: 'Discover stylish, practical and affordable kitchen and home essentials at FLICKER Kitchen Synergy Ltd.',
  metadataBase: new URL(SITE_URL),
  openGraph: { type: 'website', siteName: 'FLICKER Kitchen Synergy', locale: 'en_NG' },
};
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en" className={`${inter.variable} ${manrope.variable}`}><body className="font-sans antialiased"><CurrencyProvider><CartProvider>{children}</CartProvider></CurrencyProvider><CookieConsent /></body></html>;
}
