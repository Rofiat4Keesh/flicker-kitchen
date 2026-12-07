'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from './api-client';
import { Checkbox, FormMessage, SelectField, TextArea, TextField } from './form';

export type ProductFormValues = {
  name: string; slug: string; shortDescription: string; description: string; sku: string;
  priceAmount: string; priceCurrency: 'NGN' | 'USD'; compareAtAmount: string;
  status: 'DRAFT' | 'ACTIVE' | 'ARCHIVED'; isFeatured: boolean; isNewArrival: boolean;
  stockQuantity: string; supplierName: string; supplierSku: string; categoryId: string;
};

export const emptyProduct: ProductFormValues = {
  name: '', slug: '', shortDescription: '', description: '', sku: '', priceAmount: '', priceCurrency: 'NGN', compareAtAmount: '',
  status: 'DRAFT', isFeatured: false, isNewArrival: false, stockQuantity: '0', supplierName: '', supplierSku: '', categoryId: '',
};

export default function ProductForm({ productId, initial, categories }: { productId?: string; initial: ProductFormValues; categories: { id: string; name: string; isActive: boolean }[] }) {
  const router = useRouter();
  const [v, setV] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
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
      router.push(`/products/${res.data.id}?created=1`);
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
          <TextField label="SKU" maxLength={64} {...text('sku')} />
        </div>
      </section>

      <section className="fk-card space-y-4" aria-labelledby="pf-pricing">
        <h2 id="pf-pricing" className="text-lg font-semibold text-flicker-indigo">Pricing &amp; stock</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <TextField label="Price" required inputMode="decimal" placeholder="e.g. 42500" {...text('priceAmount')} />
          <SelectField label="Currency" {...text('priceCurrency')}>
            <option value="NGN">NGN (₦)</option>
            <option value="USD">USD ($)</option>
          </SelectField>
          <TextField label="Compare-at price" inputMode="decimal" hint="Optional original price, shown as a saving." {...text('compareAtAmount')} />
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <TextField label="Stock quantity" type="number" min={0} max={1000000} step={1} {...text('stockQuantity')} />
        </div>
      </section>

      <section className="fk-card space-y-4" aria-labelledby="pf-visibility">
        <h2 id="pf-visibility" className="text-lg font-semibold text-flicker-indigo">Visibility</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <SelectField label="Status" hint="Only Active products appear in the shop." {...text('status')}>
            <option value="DRAFT">Draft</option>
            <option value="ACTIVE">Active</option>
            <option value="ARCHIVED">Archived</option>
          </SelectField>
        </div>
        <div className="flex flex-wrap gap-6">
          <Checkbox label="Featured" hint="Highlight on the home page" checked={v.isFeatured} onChange={(e) => set('isFeatured', e.target.checked)} />
          <Checkbox label="New arrival" hint="Show the New tag" checked={v.isNewArrival} onChange={(e) => set('isNewArrival', e.target.checked)} />
        </div>
      </section>

      <section className="fk-card space-y-4" aria-labelledby="pf-supplier">
        <h2 id="pf-supplier" className="text-lg font-semibold text-flicker-indigo">Supplier (internal)</h2>
        <p className="text-sm text-stone-600">Admin-only. Never shown to customers. Supplier ordering is not automated.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Supplier name" maxLength={200} {...text('supplierName')} />
          <TextField label="Supplier SKU" maxLength={100} {...text('supplierSku')} />
        </div>
      </section>

      <FormMessage error={error} success={success} />
      <div className="flex gap-3">
        <button type="submit" className="fk-btn-primary" disabled={busy}>{busy ? 'Saving…' : productId ? 'Save changes' : 'Create product'}</button>
      </div>
    </form>
  );
}
