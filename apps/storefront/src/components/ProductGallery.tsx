'use client';
import Image from 'next/image';
import { useState } from 'react';

export default function ProductGallery({ images, name }: { images: { id: string; url: string; alt: string }[]; name: string }) {
  const [active, setActive] = useState(0);
  const main = images[active];
  return (
    <div>
      <div className="relative aspect-square overflow-hidden rounded-3xl bg-[#eeeae1]">
        {main ? <Image src={main.url} alt={main.alt} fill priority sizes="(max-width: 1024px) 100vw, 50vw" className="object-cover" /> : <div className="grid h-full place-items-center text-5xl font-black tracking-[-.07em] text-flicker-indigo/25" aria-label={`${name}: no photo yet`}>FLICKER</div>}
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
