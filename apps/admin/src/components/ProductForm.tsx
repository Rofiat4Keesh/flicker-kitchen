'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from './api-client';
import { Checkbox, FormMessage, SelectField, TextArea, TextField } from './form';

export type ProductFormValues = {
  name: string; slug: string; shortDescription: string; description: string; sku: string;
  priceAmount: string; priceCurrency: import('@flicker/db/currency').CurrencyCode; compareAtAmount: string;
  status: 'DRAFT' | 'ACTIVE' | 'ARCHIVED'; isFeatured: boolean; isNewArrival: boolean;
  stockQuantity: string; supplierName: string; supplierSku: string; categoryId: string;
  weightKg: string; lengthCm: string; widthCm: string; heightCm: string;
  supplierId: string; dispatchLocationId: string; hsCode: string; originCountry: string;
};
export type SupplierOptions = { suppliers: { id: string; name: string; isActive: boolean }[]; locations: { id: string; name: string; supplierId: string | null; isActive: boolean }[] };

export const emptyProduct: ProductFormValues = {
  name: '', slug: '', shortDescription: '', description: '', sku: '', priceAmount: '', priceCurrency: 'NGN', compareAtAmount: '',
  status: 'DRAFT', isFeatured: false, isNewArrival: false, stockQuantity: '0', supplierName: '', supplierSku: '', categoryId: '',
  weightKg: '', lengthCm: '', widthCm: '', heightCm: '',
  supplierId: '', dispatchLocationId: '', hsCode: '', originCountry: '',
};

export default function ProductForm({ productId, initial, categories, supplierOptions = { suppliers: [], locations: [] }, hasVariants = false }: { hasVariants?: boolean; productId?: string; initial: ProductFormValues; categories: { id: string; name: string; isActive: boolean }[]; supplierOptions?: SupplierOptions }) {
  const router = useRouter();
  const [v, setV] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [fe, setFe] = useState<Record<string, string[]>>({});
  const set = <K extends keyof ProductFormValues>(k: K, value: ProductFormValues[K]) => setV((prev) => ({ ...prev, [k]: value }));
  const text = (k: keyof ProductFormValues) => ({ value: v[k] as string, onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => set(k, e.target.value as never), error: fe[k] });

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setSuccess(null);
    const payload = { ...v, stockQuantity: Number(v.stockQuantity) };
    const res = await api<{ id: string }>(productId ? `/products/${productId}` : '/products', { method: productId ? 'PATCH' : 'POST', json: payload });
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      setFe(res.fieldErrors ?? {});
      return;
    }
    setFe({});
    if (!productId) {
      const newId = res.data.id;
      if (files.length > 0) {
        setBusy(true);
        setSuccess('Product created. Uploading images…');
        const form = new FormData();
        for (const f of files) form.append('files', f);
        const up = await api(`/products/${newId}/images`, { method: 'POST', form });
        setBusy(false);
        if (!up.ok) {
          router.push(`/products/${newId}?created=1&imageError=${encodeURIComponent(up.error)}`);
          return;
        }
      }
      router.push(`/products/${newId}?created=1`);
    } else {
      setSuccess('Product saved.');
      router.refresh();
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-6">
      <section className="fk-card space-y-4" aria-labelledby="pf-basics">
        <h2 id="pf-basics" className="text-lg font-semibold text-flicker-indigo">Product details</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Name" required maxLength={200} {...text('name')} />
          <TextField label="URL slug" maxLength={200} hint="Leave blank to generate from the name." {...text('slug')} />
        </div>
        <TextField label="Short description" maxLength={500} {...text('shortDescription')} />
        <TextArea label="Description" rows={5} maxLength={10000} {...text('description')} />
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField label="Category" {...text('categoryId')}>
            <option value="">— No category —</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}{c.isActive ? '' : ' (inactive)'}</option>
            ))}
          </SelectField>
          {hasVariants ? <TextField label="SKU" readOnly value="" placeholder="Set per variant" hint="Each variant has its own SKU (Options and variants)." /> : <TextField label="SKU" maxLength={64} {...text('sku')} />}
        </div>
      </section>

      <section className="fk-card space-y-4" aria-labelledby="pf-pricing">
        <h2 id="pf-pricing" className="text-lg font-semibold text-flicker-indigo">Pricing &amp; stock</h2>
        {hasVariants && <p className="rounded-xl bg-flicker-grey/60 px-3 py-2 text-sm text-flicker-indigo" data-testid="variant-pricing-note">This product has options. Price, compare-at price, stock, SKU and supplier mapping are set per variant under Options and variants; the values here follow them (lowest price, total stock).</p>}
        <div className="grid gap-4 sm:grid-cols-3">
          <TextField label="Price" required inputMode="decimal" placeholder="e.g. 42500" {...text('priceAmount')} readOnly={hasVariants} />
          <SelectField label="Currency" {...text('priceCurrency')}>
            <option value="NGN">NGN (₦)</option>
            <option value="USD">USD ($)</option>
          </SelectField>
          <TextField label="Compare-at price" inputMode="decimal" hint="Optional original price, shown as a saving." {...text('compareAtAmount')} readOnly={hasVariants} />
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <TextField label="Stock quantity" type="number" min={0} max={1000000} step={1} {...text('stockQuantity')} readOnly={hasVariants} />
        </div>
      </section>

      <section className="fk-card space-y-4" aria-labelledby="pf-visibility">
        <h2 id="pf-visibility" className="text-lg font-semibold text-flicker-indigo">Visibility</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <SelectField label="Status" hint="Only Active products appear in the shop." {...text('status')}>
            <option value="DRAFT">Draft (hidden from the shop)</option>
            <option value="ACTIVE">Active (published in the shop)</option>
            <option value="ARCHIVED">Archived (hidden)</option>
          </SelectField>
        </div>
        <div className="flex flex-wrap gap-6">
          <Checkbox label="Featured" hint="Highlight on the home page" checked={v.isFeatured} onChange={(e) => set('isFeatured', e.target.checked)} />
          <Checkbox label="New arrival" hint="Show the New tag" checked={v.isNewArrival} onChange={(e) => set('isNewArrival', e.target.checked)} />
        </div>
      </section>

      <section className="fk-card space-y-4" aria-labelledby="pf-shipping">
        <h2 id="pf-shipping" className="text-lg font-semibold text-flicker-indigo">Shipping</h2>
        <p className="text-sm text-stone-600">Packed weight and size, used with the delivery zones to calculate the delivery fee. Without a weight, the fee is confirmed with the customer by hand.</p>
        <div className="grid gap-4 sm:grid-cols-4">
          {hasVariants && <p className="sm:col-span-4 text-xs text-stone-500">Variants with their own weight and size use those; these values are the fallback.</p>}
          <TextField label="Weight (kg)" inputMode="decimal" placeholder="e.g. 1.2" {...text('weightKg')} />
          <TextField label="Length (cm)" inputMode="decimal" {...text('lengthCm')} />
          <TextField label="Width (cm)" inputMode="decimal" {...text('widthCm')} />
          <TextField label="Height (cm)" inputMode="decimal" {...text('heightCm')} />
        </div>
      </section>

      <section className="fk-card space-y-4" aria-labelledby="pf-supplier">
        <h2 id="pf-supplier" className="text-lg font-semibold text-flicker-indigo">Supplier (internal)</h2>
        <p className="text-sm text-stone-600">Admin-only. Never shown to customers. Supplier ordering is not automated. Manage suppliers and dispatch locations on the Suppliers page.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField label="Supplier" {...text('supplierId')}>
            <option value="">{supplierOptions.suppliers.length ? 'None (or type a name below)' : 'No suppliers yet'}</option>
            {supplierOptions.suppliers.filter((s) => s.isActive || s.id === v.supplierId).map((s) => <option key={s.id} value={s.id}>{s.name}{s.isActive ? '' : ' (inactive)'}</option>)}
          </SelectField>
          <SelectField label="Ships from" {...text('dispatchLocationId')}>
            <option value="">Not set</option>
            {supplierOptions.locations.filter((l) => (l.isActive || l.id === v.dispatchLocationId) && (!v.supplierId || !l.supplierId || l.supplierId === v.supplierId)).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </SelectField>
          {!v.supplierId && <TextField label="Supplier name (free text)" maxLength={200} {...text('supplierName')} />}
          {hasVariants ? <TextField label="Supplier SKU" readOnly value="" placeholder="Set per variant" /> : <TextField label="Supplier SKU" maxLength={100} {...text('supplierSku')} />}
          <TextField label="HS code (customs, optional)" maxLength={14} placeholder="e.g. 7323.93" {...text('hsCode')} />
          <TextField label="Country of origin (ISO code, optional)" maxLength={2} placeholder="e.g. CN" {...text('originCountry')} />
        </div>
      </section>

      {!productId && (
        <section className="fk-card space-y-3" aria-labelledby="pf-images">
          <h2 id="pf-images" className="text-lg font-semibold text-flicker-indigo">Images</h2>
          <p className="text-sm text-stone-600">Optional. JPEG, PNG or WebP. The first image is the main image in the shop. You can add, replace, reorder and delete images after creating the product.</p>
          <label htmlFor="pf-files" className="block text-sm font-medium text-stone-800">Choose images</label>
          <input id="pf-files" type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(e) => setFiles(Array.from(e.target.files ?? []))} className="block w-full text-sm file:mr-3 file:rounded-full file:border-0 file:bg-flicker-grey file:px-4 file:py-2 file:font-semibold file:text-flicker-indigo" />
          {files.length > 0 && <p className="text-sm text-stone-600">{files.length} image{files.length === 1 ? '' : 's'} selected: {files.map((f) => f.name).join(', ')}</p>}
        </section>
      )}

      <FormMessage error={error} success={success} />
      <div className="flex gap-3">
        <button type="submit" className="fk-btn-primary" disabled={busy}>{busy ? 'Saving…' : productId ? 'Save changes' : 'Create product'}</button>
      </div>
    </form>
  );
}
