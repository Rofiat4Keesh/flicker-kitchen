'use client';
import Image from 'next/image';
import { useEffect, useState } from 'react';
import { PhotoComingSoon } from './ProductImage';

export default function ProductGallery({ images, name, category }: { images: { id: string; url: string; alt: string }[]; name: string; category?: string | null }) {
  const [active, setActive] = useState(0);
  const main = images[active];
  // Choosing a product option shows that option's own photo.
  useEffect(() => {
    const onVariant = (e: Event) => {
      const i = images.findIndex((img) => img.id === (e as CustomEvent<string>).detail);
      if (i >= 0) setActive(i);
    };
    window.addEventListener('fk:variant-image', onVariant);
    return () => window.removeEventListener('fk:variant-image', onVariant);
  }, [images]);
  return (
    <div>
      <div className="relative aspect-square overflow-hidden rounded-3xl bg-[#eeeae1]">
        {main ? <Image src={main.url} alt={main.alt} fill priority sizes="(max-width: 1024px) 100vw, 50vw" className="object-cover" /> : <PhotoComingSoon alt={name} category={category} sizes="(max-width: 1024px) 100vw, 50vw" large />}
      </div>
      {images.length > 1 && (
        <div className="mt-3 flex gap-3 overflow-x-auto" role="list" aria-label="Product photos">
          {images.map((img, i) => (
            <button key={img.id} type="button" role="listitem" onClick={() => setActive(i)} aria-label={`Show photo ${i + 1}`} aria-current={i === active} className={`relative h-20 w-20 shrink-0 overflow-hidden rounded-xl ring-2 ${i === active ? 'ring-flicker-indigo' : 'ring-transparent'}`}>
              <Image src={img.url} alt="" fill sizes="80px" className="object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
