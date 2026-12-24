import { COMPANY_NAME, COMPANY_RC } from '@/lib/company';

/** Legal identity line shown on every policy (legal) page: company name and CAC registration number. */
export default function LegalEntity() {
  return (
    <p data-testid="legal-entity" className="mt-8 max-w-2xl border-t border-stone-200 pt-4 text-sm leading-6 text-stone-600">
      These policies are issued by <strong className="font-semibold text-flicker-indigo">{COMPANY_NAME}</strong>, a company registered in Nigeria with registration number <strong className="font-semibold text-flicker-indigo">{COMPANY_RC}</strong>.
    </p>
  );
}
