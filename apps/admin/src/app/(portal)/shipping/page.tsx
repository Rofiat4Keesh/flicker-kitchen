import Link from 'next/link';
import ShippingZoneForm, { emptyZone } from '@/components/ShippingZoneForm';
import ZoneTemplateButton from '@/components/ZoneTemplateButton';
import { GEOPOLITICAL_ZONES } from '@flicker/db/shipping';
import { Badge, Notice, PageHeader } from '@/components/ui';
import { requireAdmin } from '@/lib/auth/current';
import { can } from '@/lib/auth/permissions';
import { formatDate, formatMoney } from '@/lib/format';
import { exampleFee, listZones, productsMissingWeight, uncoveredStates } from '@/server/shipping';

export const metadata = { title: 'Shipping' };

export default async function ShippingPage() {
  const admin = await requireAdmin('shipping:manage');
  const [zones, uncovered, missing] = await Promise.all([listZones(), uncoveredStates(), productsMissingWeight()]);
  const names = new Set(zones.map((z) => z.name.toLowerCase()));
  const templateMissing = GEOPOLITICAL_ZONES.filter((g) => !names.has(g.name.toLowerCase())).map((g) => g.name);
  const taken = (exceptId?: string) => Object.fromEntries(zones.filter((z) => z.isActive && z.id !== exceptId).flatMap((z) => z.states.map((s) => [s, z.name])));
  return (
    <>
      <PageHeader title="Shipping zones and delivery fees" description="Hybrid shipping: the fee depends on the delivery state (zone) and the parcel's chargeable weight, the greater of the actual weight and the volumetric weight (length × width × height ÷ divisor)." />
      <div className="mb-6 space-y-3">
        <Notice>Fee = base fee + fee per extra kg × (chargeable weight − weight included). Fees and delivery estimates are entered here by staff; none are built in. If a state has no active zone, a zone has no fees, or a product has no weight, the customer sees <strong>“delivery fee to be confirmed”</strong> and your team confirms it, as before. International delivery is not offered.</Notice>
        {uncovered.length > 0 && <Notice tone="warn">No active zone for {uncovered.length} state(s): {uncovered.join(', ')}.</Notice>}
        {templateMissing.length > 0 && (
          <div className="fk-card space-y-2">
            <p className="text-sm text-stone-700"><strong>Quick start:</strong> add Nigeria&apos;s six geopolitical zones (North Central with the FCT, North East, North West, South East, South South, South West) as <strong>inactive</strong> zones with <strong>no fees and no estimate</strong>. Nothing changes for customers until you enter the agreed fees and make a zone active.</p>
            <ZoneTemplateButton missing={templateMissing} />
          </div>
        )}
        {missing.length > 0 && (
          <Notice tone="warn">
            {missing.length >= 20 ? 'At least 20' : missing.length} active product(s) have no weight, so their delivery fee is confirmed by hand:{' '}
            {missing.map((p, i) => <span key={p.id}>{i > 0 && ', '}{can(admin.role, 'products:manage') ? <Link className="fk-link" href={`/products/${p.id}`}>{p.name}</Link> : p.name}</span>)}.
          </Notice>
        )}
      </div>
      <div className="space-y-6">
        {zones.map((z) => (
          <section key={z.id} className="fk-card space-y-4" aria-labelledby={`zone-${z.id}`} data-testid="shipping-zone">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id={`zone-${z.id}`} className="text-lg font-semibold text-flicker-indigo">{z.name}</h2>
              <div className="flex items-center gap-2 text-xs text-stone-600">
                <Badge value={z.isActive ? 'ACTIVE' : 'ARCHIVED'} label={z.isActive ? 'Active' : 'Inactive'} />
                {[1, 5].map((kg) => { const f = exampleFee(z, kg); return f !== null ? <span key={kg}>{kg} kg ≈ {formatMoney(f)}</span> : null; })}
                <span>Updated {formatDate(z.updatedAt)}{z.updatedByName ? ` by ${z.updatedByName}` : ''}</span>
              </div>
            </div>
            <ShippingZoneForm
              zoneId={z.id}
              takenStates={taken(z.id)}
              initial={{ name: z.name, description: z.description ?? '', states: z.states, estimate: z.estimate ?? '', baseFee: z.baseFee?.toString() ?? '', perKgFee: z.perKgFee?.toString() ?? '', includedKg: z.includedKg.toString(), volumetricDivisor: String(z.volumetricDivisor), isActive: z.isActive, sortOrder: String(z.sortOrder) }}
            />
          </section>
        ))}
        <section className="fk-card space-y-4" aria-labelledby="new-zone">
          <h2 id="new-zone" className="text-lg font-semibold text-flicker-indigo">Add a zone</h2>
          <ShippingZoneForm initial={emptyZone} takenStates={taken()} />
        </section>
      </div>
    </>
  );
}
