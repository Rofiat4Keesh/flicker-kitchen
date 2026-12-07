/** Star rating display (approved reviews only). */
export default function Stars({ average, count, className = '' }: { average: number; count: number; className?: string }) {
  const pct = Math.max(0, Math.min(100, (average / 5) * 100));
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs text-stone-600 ${className}`}>
      <span className="relative inline-block leading-none tracking-[2px]" aria-hidden>
        <span className="text-stone-300">★★★★★</span>
        <span className="absolute inset-0 overflow-hidden whitespace-nowrap text-flicker-orange" style={{ width: `${pct}%` }}>★★★★★</span>
      </span>
      <span className="sr-only">Rated {average} out of 5 from {count} review{count === 1 ? '' : 's'}</span>
      <span aria-hidden>{average.toFixed(1)} ({count})</span>
    </span>
  );
}
