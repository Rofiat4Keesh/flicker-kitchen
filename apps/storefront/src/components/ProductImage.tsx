'use client';
import Image from 'next/image';
import { useState } from 'react';
import { placeholderImage } from '@/lib/placeholders';

/**
 * Product photo. With no photo (or a file that cannot be loaded) it shows the category's branded placeholder
 * tile, labelled "Photo coming soon": a placeholder is never presented as a photograph of the product.
 */
export default function ProductImage({ src, alt, sizes, className = '', priority = false, category }: { src?: string | null; alt: string; sizes: string; className?: string; priority?: boolean; category?: string | null }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return <PhotoComingSoon alt={alt} sizes={sizes} category={category} />;
  return <Image src={src} alt={alt} fill sizes={sizes} priority={priority} onError={() => setFailed(true)} className={`object-cover ${className}`} />;
}

export function PhotoComingSoon({ alt, sizes, category, large = false }: { alt: string; sizes: string; category?: string | null; large?: boolean }) {
  return (
    <div className="relative h-full w-full" role="img" aria-label={`${alt}: photo coming soon`} data-testid="photo-coming-soon">
      <Image src={placeholderImage(category)} alt="" fill sizes={sizes} className="object-cover" />
      <span className={`absolute inset-x-0 bottom-0 text-center font-semibold uppercase text-flicker-indigo/60 ${large ? 'pb-6 text-xs tracking-[.25em]' : 'pb-3 text-[10px] tracking-[.2em]'}`}>Photo coming soon</span>
    </div>
  );
}
