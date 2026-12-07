import ReviewForm from './ReviewForm';
import type { PublicReview } from '@/lib/reviews';

function Stars({ value, label }: { value: number; label: string }) {
  return <span role="img" aria-label={label} className="tracking-tight text-flicker-orange">{'★★★★★'.slice(0, Math.round(value))}<span className="text-stone-300">{'★★★★★'.slice(Math.round(value))}</span></span>;
}

export default function ProductReviews({ productId, reviews, count, average }: { productId: string; reviews: PublicReview[]; count: number; average: number | null }) {
  return (
    <section aria-labelledby="reviews" className="mt-14 border-t border-stone-200 pt-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 id="reviews" className="font-heading text-2xl font-semibold text-flicker-indigo">Customer reviews</h2>
        {count > 0 && average !== null && <p className="text-sm text-stone-600" data-testid="review-summary"><Stars value={average} label={`${average} out of 5 stars`} /> {average} out of 5 · {count} verified review{count === 1 ? '' : 's'}</p>}
      </div>
      <div className="mt-6 grid gap-8 lg:grid-cols-[1fr_380px]">
        <div>
          {reviews.length === 0 ? <p className="text-sm text-stone-600">No reviews yet.</p> : (
            <ul className="space-y-5">
              {reviews.map((r) => (
                <li key={r.id} className="rounded-2xl bg-white p-5 shadow-soft">
                  <div className="flex flex-wrap items-center justify-between gap-2"><Stars value={r.rating} label={`${r.rating} out of 5 stars`} /><span className="text-xs text-stone-500">{r.displayName} · Verified purchase · {new Date(r.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</span></div>
                  {r.title && <p className="mt-2 font-semibold text-flicker-indigo">{r.title}</p>}
                  <p className="mt-1 whitespace-pre-line text-sm leading-6 text-stone-700">{r.body}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
        <ReviewForm productId={productId} />
      </div>
    </section>
  );
}
