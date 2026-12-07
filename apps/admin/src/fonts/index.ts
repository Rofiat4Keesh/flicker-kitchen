import localFont from 'next/font/local';

/** Self-hosted brand fonts (SIL OFL 1.1, see LICENSE-FONTS.txt): Manrope for headings, Inter for body and UI. */
export const manrope = localFont({ src: './manrope-latin-wght-normal.woff2', variable: '--font-manrope', weight: '200 800', display: 'swap' });
export const inter = localFont({ src: './inter-latin-wght-normal.woff2', variable: '--font-inter', weight: '100 900', display: 'swap' });
