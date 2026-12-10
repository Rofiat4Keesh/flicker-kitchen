'use client';
import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';
import { useId } from 'react';

type Common = { label: string; error?: string[]; hint?: ReactNode };

function Described({ id, error, hint }: { id: string; error?: string[]; hint?: ReactNode }) {
  return (
    <>
      {hint && !error?.length && <p id={`${id}-hint`} className="mt-1 text-xs text-stone-500">{hint}</p>}
      {error?.length ? <p id={`${id}-err`} className="mt-1 text-xs font-medium text-[#9a4528]">{error.join(' ')}</p> : null}
    </>
  );
}

const describedBy = (id: string, error?: string[], hint?: ReactNode) => (error?.length ? `${id}-err` : hint ? `${id}-hint` : undefined);

export function TextField({ label, error, hint, ...rest }: Common & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="fk-label">{label}{rest.required && <span aria-hidden className="text-flicker-orange-deep"> *</span>}</label>
      <input id={id} className="fk-input" aria-invalid={error?.length ? true : undefined} aria-describedby={describedBy(id, error, hint)} {...rest} />
      <Described id={id} error={error} hint={hint} />
    </div>
  );
}

export function TextArea({ label, error, hint, ...rest }: Common & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="fk-label">{label}</label>
      <textarea id={id} className="fk-input min-h-24" aria-invalid={error?.length ? true : undefined} aria-describedby={describedBy(id, error, hint)} {...rest} />
      <Described id={id} error={error} hint={hint} />
    </div>
  );
}

export function SelectField({ label, error, hint, children, ...rest }: Common & SelectHTMLAttributes<HTMLSelectElement>) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="fk-label">{label}</label>
      <select id={id} className="fk-input" aria-invalid={error?.length ? true : undefined} aria-describedby={describedBy(id, error, hint)} {...rest}>
        {children}
      </select>
      <Described id={id} error={error} hint={hint} />
    </div>
  );
}

export function Checkbox({ label, hint, ...rest }: { label: string; hint?: string } & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return (
    <div className="flex items-start gap-3">
      <input id={id} type="checkbox" className="mt-0.5 h-4 w-4 rounded border-stone-300 accent-flicker-indigo" {...rest} />
      <label htmlFor={id} className="text-sm">
        <span className="font-medium text-stone-800">{label}</span>
        {hint && <span className="block text-xs text-stone-500">{hint}</span>}
      </label>
    </div>
  );
}

export function FormMessage({ error, success }: { error?: string | null; success?: string | null }) {
  return (
    <div aria-live="polite">
      {error && <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800 ring-1 ring-rose-200">{error}</p>}
      {success && !error && <p role="status" className="rounded-xl bg-flicker-grey/70 px-4 py-3 text-sm font-medium text-flicker-indigo">{success}</p>}
    </div>
  );
}
