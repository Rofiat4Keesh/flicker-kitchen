/**
 * Flicker Kitchen logo: orange flame mark + FLICKER wordmark (Manrope) + company line.
 * Pure SVG/text so it stays sharp at any size and needs no image request.
 */
export function FlameMark({ className = 'h-8 w-8' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true" focusable="false">
      <path fill="#FF7A00" d="M6 30C6 18 10 9.5 23 3.5c-1.7 3.6-3.3 6-6.4 8.2C13.4 14 12.4 18 12.4 30Z" />
      <path fill="#FF7A00" d="M13.2 19.2c3.2-3.9 8-5.4 13.6-5.4-2 4.2-6.4 6.6-13.6 7.4Z" />
    </svg>
  );
}

export default function Logo({ tone = 'dark', subtitle = 'KITCHEN SYNERGY LTD', size = 'md' }: { tone?: 'dark' | 'light'; subtitle?: string; size?: 'sm' | 'md' | 'lg' }) {
  const word = size === 'lg' ? 'text-4xl' : size === 'sm' ? 'text-xl' : 'text-2xl sm:text-3xl';
  const mark = size === 'lg' ? 'h-11 w-11' : size === 'sm' ? 'h-6 w-6' : 'h-8 w-8 sm:h-9 sm:w-9';
  return (
    <span className={`inline-flex items-end gap-1.5 leading-none ${tone === 'light' ? 'text-white' : 'text-flicker-indigo'}`}>
      <FlameMark className={`${mark} shrink-0 -mb-0.5`} />
      <span className="flex flex-col">
        <span className={`font-heading font-extrabold tracking-[-.04em] ${word}`}>FLICKER</span>
        {subtitle && <span className={`mt-1 text-[8px] font-semibold tracking-[.3em] ${tone === 'light' ? 'text-white/70' : 'text-flicker-indigo/80'}`}>{subtitle}</span>}
      </span>
    </span>
  );
}
