import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = {
  title: 'FLICKER | Elevate Your Kitchen & Home',
  description: 'Discover stylish, practical and affordable kitchen and home essentials at FLICKER Kitchen Synergy Ltd.',
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || 'https://flickerkitchensyn.com'),
};
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body className="antialiased">{children}</body></html>;
}
