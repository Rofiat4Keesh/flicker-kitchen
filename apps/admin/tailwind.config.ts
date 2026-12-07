import type { Config } from 'tailwindcss';

/** Approved Flicker Kitchen brand palette and typography (shared by the Storefront and Admin Portal). */
const config: Config = {
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        flicker: {
          indigo: { DEFAULT: '#0F2D3A', dark: '#0A2230' }, // Deep Indigo (primary)
          orange: { DEFAULT: '#FF7A00', deep: '#B35500', light: '#FFE3C7' }, // Vibrant Orange (accent); "deep" for readable text on light backgrounds
          cream: '#FFF6ED', // Warm Cream (background)
          grey: '#E6E8EB', // Soft Grey (surface)
          sage: '#9CB39E', // Sage Green (support)
        },
      },
      fontFamily: {
        sans: ['var(--font-inter)', 'Inter', 'Arial', 'Helvetica', 'sans-serif'],
        heading: ['var(--font-manrope)', 'Manrope', 'var(--font-inter)', 'Arial', 'sans-serif'],
      },
      boxShadow: { soft: '0 12px 35px rgba(15, 45, 58, .08)' },
    },
  },
  plugins: [],
};
export default config;
