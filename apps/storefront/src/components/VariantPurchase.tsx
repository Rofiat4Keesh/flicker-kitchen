'use client';
import { useEffect, useMemo, useState } from 'react';
import type { StoreVariant } from '@/lib/products';
import type { Currency } from '@/lib/products';
import { CurrencyNote, Price } from './CurrencyProvider';
import DeliveryCheck from './DeliveryCheck';
import ProductBuyBox from './ProductBuyBox';

/** Event the product gallery listens to, so choosing an option shows that option's photo. */
export const VARIANT_IMAGE_EVENT = 'fk:variant-image';

type Props = {
  productId: string; productName: string; currency: Currency;
  optionNames: string[]; variants: StoreVariant[]; initialVariantId: string | null;
};

const matches = (v: StoreVariant, sel: Record<string, string>, except?: string) =>
  Object.entries(sel).every(([k, val]) => k === except || !val || v.options[k] === val);

/**
 * Option picker for a product with variants (colour, size, design…). Choosing options updates the price,
 * stock status, SKU, photo and delivery check, and what is added to the cart is exactly that variant.
 * The chosen variant is kept in the address (?variant=…) so the page can be shared or bookmarked.
 */
export default function VariantPurchase({ productId, productName, currency, optionNames, variants, initialVariantId }: Props) {
  const initial = variants.find((v) => v.id === initialVariantId) ?? variants.find((v) => v.inStock) ?? variants[0];
  const [selected, setSelected] = useState<Record<string, string>>(() => ({ ...initial.options }));
  const current = useMemo(() => variants.find((v) => optionNames.every((n) => v.options[n] === selected[n])) ?? null, [variants, optionNames, selected]);

  const values = useMemo(() => optionNames.map((name) => ({ name, values: [...new Set(variants.map((v) => v.options[name]).filter(Boolean))] })), [optionNames, variants]);

  useEffect(() => {
    if (!current) return;
    const url = new URL(window.location.href);
    url.searchParams.set('variant', current.id);
    window.history.replaceState(null, '', url);
    if (current.imageId) window.dispatchEvent(new CustomEvent(VARIANT_IMAGE_EVENT, { detail: current.imageId }));
  }, [current]);

  function choose(name: string, value: string) {
    const next = { ...selected, [name]: value };
    if (variants.some((v) => matches(v, next))) return setSelected(next);
    // That combination does not exist: keep the new value and the closest variant that has it (in stock first).
    const candidates = variants.filter((v) => v.options[name] === value);
    const best = candidates.sort((a, b) => Number(b.inStock) - Number(a.inStock) || optionNames.filter((n) => b.options[n] === selected[n]).length - optionNames.filter((n) => a.options[n] === selected[n]).length)[0];
    if (best) setSelected({ ...best.options });
  }

  const price = current?.price ?? Math.min(...variants.map((v) => v.price));
  const saving = current?.compareAt;
  return (
    <div data-testid="variant-purchase">
      <p className="mt-4 text-2xl font-bold text-flicker-indigo" aria-live="polite" data-testid="variant-price">
        {!current && 'From '}<Price amount={price} currency={currency} />
        {saving && <Price className="ml-3 text-base font-normal text-stone-400 line-through" amount={saving} currency={currency} />}
      </p>
      <div className="mt-1"><CurrencyNote chargeCurrency={currency} /></div>
      <p className={`mt-2 text-sm font-medium ${current?.inStock ? 'text-flicker-indigo' : 'text-[#9a4528]'}`} aria-live="polite" data-testid="variant-stock">
        {!current ? '● This combination is not available' : current.inStock ? '● In stock' : '● Out of stock'}
      </p>

      <div className="mt-6 space-y-5">
        {values.map(({ name, values: list }) => (
          <fieldset key={name} data-testid={`option-${name}`}>
            <legend className="text-sm font-semibold text-flicker-indigo">{name}: <span className="font-normal text-stone-700">{selected[name] || 'Choose'}</span></legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {list.map((value) => {
                const others = { ...selected, [name]: value };
                const combo = variants.filter((v) => matches(v, others));
                const exists = combo.length > 0;
                const inStock = combo.some((v) => v.inStock);
                const checked = selected[name] === value;
                return (
                  <label key={value} className={`relative cursor-pointer rounded-full border px-4 py-2 text-sm transition focus-within:ring-2 focus-within:ring-flicker-orange focus-within:ring-offset-1 ${checked ? 'border-flicker-indigo bg-flicker-indigo text-white' : 'border-stone-300 bg-white text-stone-800 hover:border-flicker-indigo'} ${!exists || !inStock ? 'opacity-60' : ''}`}>
                    <input type="radio" className="sr-only" name={`opt-${name}`} value={value} checked={checked} onChange={() => choose(name, value)} />
                    <span className={!inStock ? 'line-through decoration-1' : ''}>{value}</span>
                    {!inStock && <span className="sr-only"> (out of stock)</span>}
                  </label>
                );
              })}
            </div>
          </fieldset>
        ))}
      </div>

      <div className="mt-7">
        {current ? <ProductBuyBox productId={productId} variantId={current.id} productName={`${productName} (${optionNames.map((n) => current.options[n]).join(' / ')})`} inStock={current.inStock} />
          : <p className="rounded-xl bg-stone-100 px-4 py-3 text-sm text-stone-700">Choose another combination of options.</p>}
      </div>
      <div className="mt-6"><DeliveryCheck productId={productId} variantId={current?.id ?? initial.id} /></div>
      {current?.sku && <p className="mt-4 text-xs text-stone-600" data-testid="variant-sku"><span className="font-semibold text-stone-700">SKU</span> {current.sku}{current.weightKg ? ` · ${current.weightKg} kg` : ''}</p>}
    </div>
  );
}
