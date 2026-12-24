/** Small, original line icons (24×24, stroke = currentColor). Decorative: always aria-hidden. */
export type IconName = 'search' | 'heart' | 'heartFilled' | 'user' | 'bag' | 'menu' | 'close' | 'chevron' | 'check' | 'truck' | 'shield' | 'phone' | 'tag' | 'sparkle' | 'box' | 'arrowRight' | 'home' | 'globe' | 'info' | 'mail';

const PATHS: Record<IconName, React.ReactNode> = {
  search: <><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.5 4.5" /></>,
  heart: <path d="M12 20s-7.5-4.6-7.5-10.1A4.4 4.4 0 0 1 12 7.3a4.4 4.4 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20Z" />,
  heartFilled: <path fill="currentColor" d="M12 20s-7.5-4.6-7.5-10.1A4.4 4.4 0 0 1 12 7.3a4.4 4.4 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20Z" />,
  user: <><circle cx="12" cy="8.5" r="3.8" /><path d="M4.5 20c1.2-3.6 4-5.3 7.5-5.3s6.3 1.7 7.5 5.3" /></>,
  bag: <><path d="M5.5 8h13l-1 12h-11l-1-12Z" /><path d="M9 8V6.8a3 3 0 0 1 6 0V8" /></>,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  chevron: <path d="m6 9 6 6 6-6" />,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  truck: <><path d="M3 6.5h11v9H3zM14 10h3.8l3.2 3.2v2.3h-7" /><circle cx="7" cy="17.5" r="1.8" /><circle cx="17" cy="17.5" r="1.8" /></>,
  shield: <><path d="M12 3.5 19 6v5.5c0 4.3-3 7.5-7 9-4-1.5-7-4.7-7-9V6l7-2.5Z" /><path d="m9 12 2.2 2.2L15.5 10" /></>,
  phone: <path d="M6.6 4h2.6l1.3 4-1.9 1.3a10 10 0 0 0 6.1 6.1l1.3-1.9 4 1.3v2.6A1.6 1.6 0 0 1 18.4 19 14.5 14.5 0 0 1 5 5.6 1.6 1.6 0 0 1 6.6 4Z" />,
  tag: <><path d="M3.5 12.2V4.5h7.7l9.3 9.3-7.7 7.7-9.3-9.3Z" /><circle cx="8" cy="9" r="1.4" /></>,
  sparkle: <path d="M12 3.5 13.8 9l5.7 1.9-5.7 1.9L12 18.5l-1.8-5.7L4.5 10.9 10.2 9 12 3.5Z" />,
  box: <><path d="m12 3.5 8 4v9l-8 4-8-4v-9l8-4Z" /><path d="m4 7.5 8 4 8-4M12 11.5v9" /></>,
  arrowRight: <path d="M5 12h14m-5-5 5 5-5 5" />,
  home: <><path d="M4 11 12 4.5l8 6.5" /><path d="M6.5 9.5V19.5h11V9.5" /></>,
  globe: <><circle cx="12" cy="12" r="8.5" /><path d="M3.5 12h17M12 3.5c2.4 2.3 3.6 5.2 3.6 8.5s-1.2 6.2-3.6 8.5c-2.4-2.3-3.6-5.2-3.6-8.5S9.6 5.8 12 3.5Z" /></>,
  info: <><circle cx="12" cy="12" r="8.5" /><path d="M12 11v5.5M12 7.8v.2" /></>,
  mail: <><path d="M3.5 6.5h17v11h-17z" /><path d="m4 7 8 6 8-6" /></>,
};

export function Icon({ name, className = 'h-5 w-5' }: { name: IconName; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden focusable="false" className={className}>
      {PATHS[name]}
    </svg>
  );
}
