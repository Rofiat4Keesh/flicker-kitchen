'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { btnDark, Field, FormMessage } from './Field';
import { useTurnstile } from './Turnstile';

type Eligibility = { eligible: boolean; reason: 'signin' | 'already' | 'not_purchased' | null; status?: string };

export default function ReviewForm({ productId }: { productId: string }) {
  const pathname = usePathname();
  const [elig, setElig] = useState<Eligibility | null>(null);
  const [rating, setRating] = useState(0);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fe, setFe] = useState<Record<string, string[]>>({});
  const [done, setDone] = useState(false);
  const ts = useTurnstile('product_review');

  useEffect(() => {
    fetch(`/api/reviews/eligibility?productId=${encodeURIComponent(productId)}`, { cache: 'no-store' }).then((r) => r.json()).then((b) => setElig(b.data)).catch(() => {});
  }, [productId]);

  if (!elig) return null;
  if (done) return <p role="status" className="rounded-xl bg-flicker-cream p-4 text-sm text-flicker-indigo">Thank you! Your review has been received and will appear after it is checked by our team.</p>;
  if (!elig.eligible) {
    const msg = elig.reason === 'signin'
      ? <>Bought this item? <Link href={`/account/login?next=${encodeURIComponent(pathname)}`} className="font-semibold underline">Sign in</Link> to review it.</>
      : elig.reason === 'already' ? <>You have reviewed this product{elig.status === 'PENDING' ? '; it will appear after it is checked by our team' : ''}.</>
      : <>Reviews can be written by customers who have received this product.</>;
    return <p className="text-sm text-stone-600">{msg}</p>;
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    const res = await fetch('/api/reviews', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ productId, rating, title, body, turnstileToken: ts.token }) });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    ts.reset();
    if (!res.ok) { setError(data.error ?? 'Could not send your review.'); setFe(data.fieldErrors ?? {}); return; }
    setDone(true);
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4 rounded-2xl bg-white p-5 shadow-soft" aria-labelledby="write-review">
      <h3 id="write-review" className="font-heading font-semibold text-flicker-indigo">Write a review</h3>
      <fieldset>
        <legend className="mb-1 text-sm font-medium text-stone-700">Your rating <span aria-hidden className="text-flicker-orange-deep">*</span></legend>
        <div className="flex gap-1" role="radiogroup" aria-label="Rating">
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} className="cursor-pointer">
              <input type="radio" name="rating" value={n} className="peer sr-only" checked={rating === n} onChange={() => setRating(n)} />
              <span aria-hidden className={`text-2xl peer-focus-visible:ring-2 peer-focus-visible:ring-flicker-orange ${n <= rating ? 'text-flicker-orange' : 'text-stone-300'}`}>★</span>
              <span className="sr-only">{n} star{n > 1 ? 's' : ''}</span>
            </label>
          ))}
        </div>
        {fe.rating && <p className="mt-1 text-xs font-medium text-[#9a4528]">{fe.rating.join(' ')}</p>}
      </fieldset>
      <Field label="Title (optional)" maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} error={fe.title} />
      <div>
        <label htmlFor="review-body" className="mb-1 block text-sm font-medium text-stone-700">Your review <span aria-hidden className="text-flicker-orange-deep">*</span></label>
        <textarea id="review-body" rows={4} maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} aria-invalid={fe.body ? true : undefined} className="w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-sm focus:border-flicker-indigo focus:outline-none focus:ring-2 focus:ring-flicker-indigo/20" />
        {fe.body && <p className="mt-1 text-xs font-medium text-[#9a4528]">{fe.body.join(' ')}</p>}
      </div>
      <p className="text-xs text-stone-500">Shown with your first name and last initial after our team checks it.</p>
      {ts.widget}
      <FormMessage error={error} />
      <button type="submit" className={btnDark} disabled={busy || !ts.ready}>{busy ? 'Sending…' : 'Submit review'}</button>
    </form>
  );
}
