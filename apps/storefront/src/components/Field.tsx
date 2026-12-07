'use client';
import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react';

const base = 'block w-full rounded-xl border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-flicker-indigo focus:outline-none focus:ring-2 focus:ring-flicker-indigo/25 aria-[invalid=true]:border-[#9a4528]';

export function Field({ label, error, hint, className = '', ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string[]; hint?: string }) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1 block text-sm font-medium text-stone-800">{label}{props.required && <span aria-hidden className="text-[#9a4528]"> *</span>}</label>
      <input id={id} aria-invalid={Boolean(error?.length)} aria-describedby={error?.length ? `${id}-e` : hint ? `${id}-h` : undefined} className={base} {...props} />
      {hint && !error?.length && <p id={`${id}-h`} className="mt-1 text-xs text-stone-500">{hint}</p>}
      {error?.length ? <p id={`${id}-e`} className="mt-1 text-xs font-medium text-[#9a4528]">{error[0]}</p> : null}
    </div>
  );
}

export function Select({ label, error, children, className = '', ...props }: SelectHTMLAttributes<HTMLSelectElement> & { label: string; error?: string[]; children: ReactNode }) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1 block text-sm font-medium text-stone-800">{label}{props.required && <span aria-hidden className="text-[#9a4528]"> *</span>}</label>
      <select id={id} aria-invalid={Boolean(error?.length)} className={base} {...props}>{children}</select>
      {error?.length ? <p className="mt-1 text-xs font-medium text-[#9a4528]">{error[0]}</p> : null}
    </div>
  );
}

export function FormMessage({ error, success }: { error?: string | null; success?: string | null }) {
  return (
    <div aria-live="polite">
      {error && <p role="alert" className="rounded-xl bg-[#9a4528]/10 px-4 py-3 text-sm font-medium text-[#7a3520]">{error}</p>}
      {success && <p className="rounded-xl bg-flicker-sage/25 px-4 py-3 text-sm font-medium text-flicker-indigo">{success}</p>}
    </div>
  );
}

export const btnPrimary = 'inline-flex items-center justify-center rounded-full bg-flicker-orange px-6 py-3 text-sm font-semibold text-flicker-indigo transition hover:bg-[#FF8F26] focus:outline-none focus-visible:ring-2 focus-visible:ring-flicker-indigo focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60';
export const btnDark = 'inline-flex items-center justify-center rounded-full bg-flicker-indigo px-6 py-3 text-sm font-semibold text-white transition hover:bg-flicker-indigo-dark focus:outline-none focus-visible:ring-2 focus-visible:ring-flicker-orange focus-visible:ring-offset-2 disabled:opacity-60';
export const btnOutline = 'inline-flex items-center justify-center rounded-full border border-stone-300 bg-white px-6 py-3 text-sm font-semibold text-flicker-indigo transition hover:bg-flicker-grey/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-flicker-indigo disabled:opacity-60';
