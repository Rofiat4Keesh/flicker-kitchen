import type { Metadata } from 'next';
import './globals.css';
import { CartProvider } from '@/components/CartProvider';
import CookieConsent from '@/components/CookieConsent';
import { CurrencyProvider } from '@/components/CurrencyProvider';
import { inter, manrope } from '@/fonts';
export const metadata: Metadata = {
  title: 'FLICKER | Smarter Kitchen & Home Essentials for Everyday Living',
  description: 'Discover stylish, practical and affordable kitchen and home essentials at FLICKER Kitchen Synergy Ltd.',
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || 'https://flickerkitchensyn.com'),
};
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en" className={`${inter.variable} ${manrope.variable}`}><body className="font-sans antialiased"><CurrencyProvider><CartProvider>{children}</CartProvider></CurrencyProvider><CookieConsent /></body></html>;
}
