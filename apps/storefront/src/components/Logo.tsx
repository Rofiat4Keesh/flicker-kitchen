/**
 * Flicker Kitchen logo: the existing Flicker Kitchen icon only (the orange flame "F" mark from the approved
 * brand moodboard, also used for the favicon and the apron). The mark itself carries no wordmark or tagline
 * (management instruction, 10 December 2026); the footer shows the company name beside it (24 December 2026). The artwork, colour (#FF7A00) and proportions are unchanged;
 * screen readers hear "Flicker Kitchen" through the accessible label only.
 */
export function FlameMark({ className = 'h-8 w-8' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true" focusable="false">
      <path fill="#FF7A00" d="M6 30C6 18 10 9.5 23 3.5c-1.7 3.6-3.3 6-6.4 8.2C13.4 14 12.4 18 12.4 30Z" />
      <path fill="#FF7A00" d="M13.2 19.2c3.2-3.9 8-5.4 13.6-5.4-2 4.2-6.4 6.6-13.6 7.4Z" />
    </svg>
  );
}

const SIZES = { sm: 'h-10 w-10', md: 'h-11 w-11 sm:h-12 sm:w-12', lg: 'h-20 w-20' } as const;

export default function Logo({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' }) {
  return (
    <span role="img" aria-label="Flicker Kitchen" className="inline-flex leading-none" data-testid="brand-logo">
      <svg viewBox="0 0 32 32" className={SIZES[size]} aria-hidden="true" focusable="false">
        <path fill="#FF7A00" d="M6 30C6 18 10 9.5 23 3.5c-1.7 3.6-3.3 6-6.4 8.2C13.4 14 12.4 18 12.4 30Z" />
        <path fill="#FF7A00" d="M13.2 19.2c3.2-3.9 8-5.4 13.6-5.4-2 4.2-6.4 6.6-13.6 7.4Z" />
      </svg>
    </span>
  );
}
