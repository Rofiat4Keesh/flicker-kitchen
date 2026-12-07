import type { Config } from 'tailwindcss';
// Same FLICKER palette and type direction as the Storefront (apps/storefront/tailwind.config.ts).
const config: Config = {
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      colors: { flicker: { green: '#0E4A3B', gold: '#D4A257', ivory: '#F8F5EE', sage: '#D9E3DA', terracotta: '#C86B4A' } },
      fontFamily: { sans: ['Arial', 'Helvetica', 'sans-serif'] },
      boxShadow: { soft: '0 12px 35px rgba(22, 46, 37, .08)' },
    },
  },
  plugins: [],
};
export default config;
