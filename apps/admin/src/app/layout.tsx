import type { Metadata } from 'next';
import './globals.css';
import { inter, manrope } from '@/fonts';

export const metadata: Metadata = {
  title: { default: 'FLICKER Admin', template: '%s · FLICKER Admin' },
  description: 'Flicker Kitchen Synergy Ltd. — Admin Portal',
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${inter.variable} ${manrope.variable}`}>
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
