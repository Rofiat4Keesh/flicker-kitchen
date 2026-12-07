'use client';
import Image from 'next/image';
import { useState } from 'react';
import { FlameMark } from './Logo';

/** Product photo with a branded fallback when there is no image or the file cannot be loaded. */
export default function ProductImage({ src, alt, sizes, className = '', priority = false }: { src?: string | null; alt: string; sizes: string; className?: string; priority?: boolean }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-flicker-cream to-flicker-grey text-flicker-indigo/40" role="img" aria-label={`${alt} (photo coming soon)`}>
        <FlameMark className="h-10 w-10 opacity-60" />
        <span className="text-[11px] font-semibold uppercase tracking-[.2em]">Photo coming soon</span>
      </div>
    );
  }
  return <Image src={src} alt={alt} fill sizes={sizes} priority={priority} onError={() => setFailed(true)} className={`object-cover ${className}`} />;
}
