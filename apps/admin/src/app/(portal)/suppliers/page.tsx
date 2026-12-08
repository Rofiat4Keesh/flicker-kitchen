import { DispatchLocationForm, SupplierForm } from '@/components/SupplierForms';
import { Notice, PageHeader } from '@/components/ui';
import { requireAdmin } from '@/lib/auth/current';
import { listDispatchLocations, listSuppliers } from '@/server/suppliers';

export const metadata = { title: 'Suppliers' };

export default async function SuppliersPage() {
  await requireAdmin('shipping:manage');
  const [suppliers, locations] = await Promise.all([listSuppliers(), listDispatchLocations()]);
  return (
    <>
      <PageHeader title="Suppliers and dispatch locations" description="Dropshipping partners and the places parcels are sent from. Link products to them on the product page; each order's parcels record which supplier and location sent them." />
      <Notice>Supplier and dispatch details are internal: customers only see the courier, tracking number and parcel status. FLICKER remains the seller for every order.</Notice>
      <section className="fk-card mt-6 space-y-4" aria-labelledby="sup">
        <h2 id="sup" className="text-lg font-semibold text-flicker-indigo">Suppliers ({suppliers.length})</h2>
        {suppliers.map((s) => (
          <div key={s.id} className="space-y-1 border-b border-stone-100 pb-4" data-testid="supplier">
            <p className="text-xs text-stone-500">{s._count.products} product(s) · {s._count.shipments} parcel(s){s.dispatchLocations.length ? ` · ships from ${s.dispatchLocations.map((l) => l.name).join(', ')}` : ''}</p>
            <SupplierForm initial={{ id: s.id, name: s.name, contactName: s.contactName ?? '', email: s.email ?? '', phone: s.phone ?? '', notes: s.notes ?? '', isActive: s.isActive }} />
          </div>
        ))}
        <div><p className="mb-2 text-sm font-semibold text-flicker-indigo">Add a supplier</p><SupplierForm /></div>
      </section>
      <section className="fk-card mt-6 space-y-4" aria-labelledby="loc">
        <h2 id="loc" className="text-lg font-semibold text-flicker-indigo">Dispatch locations ({locations.length})</h2>
        {locations.map((l) => (
          <div key={l.id} className="space-y-1 border-b border-stone-100 pb-4" data-testid="dispatch-location">
            <p className="text-xs text-stone-500">{l._count.products} product(s) · {l._count.shipments} parcel(s)</p>
            <DispatchLocationForm suppliers={suppliers} initial={{ id: l.id, name: l.name, supplierId: l.supplierId ?? '', address: l.address ?? '', city: l.city, state: l.state ?? '', country: l.country, isActive: l.isActive }} />
          </div>
        ))}
        <div><p className="mb-2 text-sm font-semibold text-flicker-indigo">Add a dispatch location</p><DispatchLocationForm suppliers={suppliers} /></div>
      </section>
    </>
  );
}
