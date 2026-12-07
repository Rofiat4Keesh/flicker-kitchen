'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from './api-client';
import { Checkbox, FormMessage, TextArea, TextField } from './form';

type Values = { name: string; slug: string; description: string; imageUrl: string; isActive: boolean };

export default function CategoryForm({ categoryId, initial }: { categoryId?: string; initial?: Values }) {
  const router = useRouter();
  const blank: Values = { name: '', slug: '', description: '', imageUrl: '', isActive: true };
  const [v, setV] = useState<Values>(initial ?? blank);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [fe, setFe] = useState<Record<string, string[]>>({});

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setSuccess(null);
    const res = await api(categoryId ? `/categories/${categoryId}` : '/categories', { method: categoryId ? 'PATCH' : 'POST', json: v });
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      setFe(res.fieldErrors ?? {});
      return;
    }
    setFe({});
    setSuccess(categoryId ? 'Category saved.' : `Category “${v.name}” created.`);
    if (!categoryId) setV(blank);
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Name" required maxLength={120} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} error={fe.name} />
        <TextField label="URL slug" maxLength={200} hint="Leave blank to generate from the name." value={v.slug} onChange={(e) => setV({ ...v, slug: e.target.value })} error={fe.slug} />
      </div>
      <TextArea label="Description" rows={3} maxLength={2000} value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} error={fe.description} />
      <TextField label="Image URL" maxLength={500} hint="Optional. An https:// address or an /uploads/ path." value={v.imageUrl} onChange={(e) => setV({ ...v, imageUrl: e.target.value })} error={fe.imageUrl} />
      <Checkbox label="Active" hint="Inactive categories are hidden from customers." checked={v.isActive} onChange={(e) => setV({ ...v, isActive: e.target.checked })} />
      <FormMessage error={error} success={success} />
      <button type="submit" className="fk-btn-primary" disabled={busy}>{busy ? 'Saving…' : categoryId ? 'Save changes' : 'Add category'}</button>
    </form>
  );
}
