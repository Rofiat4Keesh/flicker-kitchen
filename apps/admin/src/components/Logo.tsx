/**
 * Flicker Kitchen logo: the approved logo artwork (flame mark, FLICKER wordmark and "KITCHEN SYNERGY LTD"),
 * cut from the approved brand moodboard ("Flicker Kitchen Brand Identity Moodboard.png" in the repository root)
 * with a transparent background. `tone="light"` uses the white-wordmark variant for dark backgrounds,
 * matching the moodboard's dark logo variation. FlameMark (decorative icon only) is kept for placeholders.
 */
export function FlameMark({ className = 'h-8 w-8' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true" focusable="false">
      <path fill="#FF7A00" d="M6 30C6 18 10 9.5 23 3.5c-1.7 3.6-3.3 6-6.4 8.2C13.4 14 12.4 18 12.4 30Z" />
      <path fill="#FF7A00" d="M13.2 19.2c3.2-3.9 8-5.4 13.6-5.4-2 4.2-6.4 6.6-13.6 7.4Z" />
    </svg>
  );
}

const SIZES = { sm: 'h-9', md: 'h-10 sm:h-12', lg: 'h-16' } as const;

export default function Logo({ tone = 'dark', subtitle, size = 'md' }: { tone?: 'dark' | 'light'; subtitle?: string; size?: 'sm' | 'md' | 'lg' }) {
  return (
    <span className="inline-flex flex-col items-start leading-none">
      {/* eslint-disable-next-line @next/next/no-img-element -- small static brand asset; a plain img keeps it identical in both apps */}
      <img
        src={`/admin/brand/${tone === 'light' ? 'flicker-logo-light.png' : 'flicker-logo.png'}`}
        alt="Flicker Kitchen Synergy Ltd"
        width={800}
        height={309}
        className={`${SIZES[size]} w-auto`}
        data-testid="brand-logo"
      />
      {subtitle && <span className={`mt-1.5 text-[9px] font-semibold tracking-[.3em] ${tone === 'light' ? 'text-white/70' : 'text-flicker-indigo/80'}`}>{subtitle}</span>}
    </span>
  );
}
