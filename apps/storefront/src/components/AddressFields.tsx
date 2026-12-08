'use client';
import { NIGERIAN_STATES } from '@/lib/validation';
import { Field, Select } from './Field';

export type AddressValue = { fullName: string; phone: string; line1: string; line2: string; city: string; state: string; postalCode: string; country: string };
export type CountryOption = { code: string; name: string };
export const emptyAddress: AddressValue = { fullName: '', phone: '', line1: '', line2: '', city: '', state: '', postalCode: '', country: 'NG' };
const NIGERIA: CountryOption[] = [{ code: 'NG', name: 'Nigeria' }];

/** Address form. Nigeria uses the list of states; other countries take a free-text state / region. */
export default function AddressFields({ v, set, fe, prefix = '', countries = NIGERIA }: { v: AddressValue; set: (v: AddressValue) => void; fe: Record<string, string[]>; prefix?: string; countries?: CountryOption[] }) {
  const e = (k: string) => fe[`${prefix}${k}`];
  const country = v.country || 'NG';
  const nigeria = country === 'NG';
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Recipient's full name" required autoComplete="name" value={v.fullName} onChange={(x) => set({ ...v, fullName: x.target.value })} error={e('fullName')} />
      <Field label="Recipient's phone" type="tel" required autoComplete="tel" value={v.phone} onChange={(x) => set({ ...v, phone: x.target.value })} error={e('phone')} hint={nigeria ? undefined : 'Include the country code, e.g. +44.'} />
      {countries.length > 1 ? (
        <Select className="sm:col-span-2" label="Country" required autoComplete="country" value={country} onChange={(x) => set({ ...v, country: x.target.value, state: '' })} error={e('country')}>
          {countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
        </Select>
      ) : null}
      <Field className="sm:col-span-2" label="Street address" required autoComplete="address-line1" value={v.line1} onChange={(x) => set({ ...v, line1: x.target.value })} error={e('line1')} />
      <Field className="sm:col-span-2" label="Apartment, landmark (optional)" autoComplete="address-line2" value={v.line2} onChange={(x) => set({ ...v, line2: x.target.value })} error={e('line2')} />
      <Field label="City / town" required autoComplete="address-level2" value={v.city} onChange={(x) => set({ ...v, city: x.target.value })} error={e('city')} />
      {nigeria ? (
        <Select label="State" required value={v.state} onChange={(x) => set({ ...v, state: x.target.value })} error={e('state')}>
          <option value="">Choose a state</option>
          {NIGERIAN_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
        </Select>
      ) : (
        <Field label="State / province / region" autoComplete="address-level1" value={v.state} onChange={(x) => set({ ...v, state: x.target.value })} error={e('state')} />
      )}
      <Field label={nigeria ? 'Postal code (optional)' : 'Postal / ZIP code'} autoComplete="postal-code" value={v.postalCode} onChange={(x) => set({ ...v, postalCode: x.target.value })} error={e('postalCode')} />
      {countries.length <= 1 && <div className="text-sm"><span className="mb-1 block font-medium text-stone-800">Country</span><p className="rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-stone-600">Nigeria</p></div>}
    </div>
  );
}
