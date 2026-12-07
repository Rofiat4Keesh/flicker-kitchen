'use client';
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { adminAssetUrl } from '@/lib/config';
import { api } from './api-client';
import { FormMessage } from './form';

type Img = { id: string; url: string; alt: string | null; position: number };

/** Upload several images, replace, reorder, choose the main image, edit alt text and delete product images. The first image is the main shop image. */
export default function ImageManager({ productId, images, maxImages, maxMb }: { productId: string; images: Img[]; maxImages: number; maxMb: number }) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [alts, setAlts] = useState<Record<string, string>>(Object.fromEntries(images.map((i) => [i.id, i.alt ?? ''])));

  async function run(fn: () => Promise<{ ok: boolean; error?: string }>, okMsg: string) {
    setBusy(true);
    setError(null);
    setSuccess(null);
    const res = await fn();
    setBusy(false);
    if (!res.ok) return setError(res.error ?? 'Something went wrong.');
    setSuccess(okMsg);
    router.refresh();
  }

  async function upload(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const files = fileRef.current?.files;
    if (!files?.length) return setError('Choose at least one image.');
    const form = new FormData();
    for (const f of Array.from(files)) form.append('files', f);
    await run(async () => {
      const res = await api(`/products/${productId}/images`, { form });
      if (res.ok && fileRef.current) fileRef.current.value = '';
      return res;
    }, 'Images uploaded.');
  }

  function replace(imageId: string, file: File | undefined) {
    if (!file) return;
    const form = new FormData();
    form.append('file', file);
    return run(() => api(`/products/${productId}/images/${imageId}`, { method: 'PUT', form }), 'Image replaced.');
  }

  function makeMain(index: number) {
    const order = images.map((i) => i.id);
    const [moved] = order.splice(index, 1);
    order.unshift(moved);
    return run(() => api(`/products/${productId}/images`, { method: 'PATCH', json: { imageIds: order } }), 'Main image updated.');
  }

  function move(index: number, delta: number) {
    const order = images.map((i) => i.id);
    const [moved] = order.splice(index, 1);
    order.splice(index + delta, 0, moved);
    return run(() => api(`/products/${productId}/images`, { method: 'PATCH', json: { imageIds: order } }), 'Image order saved.');
  }

  return (
    <section className="fk-card space-y-4" aria-labelledby="img-heading">
      <div>
        <h2 id="img-heading" className="text-lg font-semibold text-flicker-indigo">Images ({images.length}/{maxImages})</h2>
        <p className="text-sm text-stone-600">JPEG, PNG or WebP, up to {maxMb} MB each, {maxImages} images max. The first image is shown in the shop.</p>
      </div>
      {images.length === 0 ? (
        <p className="text-sm text-stone-500">No images yet.</p>
      ) : (
        <ol className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {images.map((img, i) => (
            <li key={img.id} className="overflow-hidden rounded-xl border border-stone-200">
              <div className="relative aspect-square bg-stone-100">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={adminAssetUrl(img.url)} alt={img.alt ?? ''} className="h-full w-full object-cover" />
                {i === 0 && <span className="absolute left-2 top-2 rounded-full bg-flicker-indigo px-2 py-0.5 text-[11px] font-semibold text-white">Main image</span>}
              </div>
              <div className="space-y-2 p-3">
                <label className="fk-label text-xs" htmlFor={`alt-${img.id}`}>Alt text (describes the image)</label>
                <div className="flex gap-2">
                  <input id={`alt-${img.id}`} className="fk-input" value={alts[img.id] ?? ''} maxLength={300} onChange={(e) => setAlts((a) => ({ ...a, [img.id]: e.target.value }))} />
                  <button type="button" className="fk-btn-secondary" disabled={busy} onClick={() => run(() => api(`/products/${productId}/images/${img.id}`, { method: 'PATCH', json: { alt: alts[img.id] ?? '' } }), 'Alt text saved.')}>Save</button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {i > 0 && <button type="button" className="fk-btn-secondary" disabled={busy} onClick={() => makeMain(i)} aria-label={`Make image ${i + 1} the main image`}>Make main</button>}
                  <label className={`fk-btn-secondary cursor-pointer ${busy ? 'pointer-events-none opacity-60' : ''}`}>
                    Replace
                    <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" aria-label={`Replace image ${i + 1}`} disabled={busy} onChange={(e) => { replace(img.id, e.target.files?.[0]); e.target.value = ''; }} />
                  </label>
                  <button type="button" className="fk-btn-secondary" disabled={busy || i === 0} onClick={() => move(i, -1)} aria-label={`Move image ${i + 1} earlier`}>← Earlier</button>
                  <button type="button" className="fk-btn-secondary" disabled={busy || i === images.length - 1} onClick={() => move(i, 1)} aria-label={`Move image ${i + 1} later`}>Later →</button>
                  <button
                    type="button"
                    className="fk-btn-danger"
                    disabled={busy}
                    onClick={() => {
                      if (window.confirm('Delete this image? This removes the file from the server.')) {
                        run(() => api(`/products/${productId}/images/${img.id}`, { method: 'DELETE' }), 'Image deleted.');
                      }
                    }}
                    aria-label={`Delete image ${i + 1}`}
                  >
                    Delete
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}
      {images.length < maxImages && (
        <form onSubmit={upload} className="flex flex-col gap-3 rounded-xl border border-dashed border-stone-300 p-4 sm:flex-row sm:items-end">
          <div className="flex-1">
            <label htmlFor="img-upload" className="fk-label">Add images</label>
            <input id="img-upload" ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" multiple className="block w-full text-sm file:mr-3 file:rounded-full file:border-0 file:bg-flicker-grey file:px-4 file:py-2 file:font-semibold file:text-flicker-indigo" />
          </div>
          <button type="submit" className="fk-btn-primary" disabled={busy}>{busy ? 'Working…' : 'Upload'}</button>
        </form>
      )}
      <FormMessage error={error} success={success} />
    </section>
  );
}
