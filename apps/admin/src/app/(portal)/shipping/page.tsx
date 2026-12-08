import Link from 'next/link';
import ShippingZoneForm, { emptyZone } from '@/components/ShippingZoneForm';
import { ApplyApprovedZonesButton, CourierForm, ShippingSettingsForm } from '@/components/ShippingSettingsForms';
import { countryName } from '@flicker/db/countries';
import { APPROVED_NIGERIA_ZONES } from '@flicker/db/shipping';
import { Badge, Notice, PageHeader, TableWrap } from '@/components/ui';
import { requireAdmin } from '@/lib/auth/current';
import { can } from '@/lib/auth/permissions';
import { formatDate, formatMoney } from '@/lib/format';
import { exampleFee, getShippingSettings, listCouriers, listZones, productsMissingWeight, stateCoverage } from '@/server/shipping';

export const metadata = { title: 'Shipping' };

export default async function ShippingPage() {
  const admin = await requireAdmin('shipping:manage');
  const [zones, coverage, missing, settings, couriers] = await Promise.all([listZones(), stateCoverage(), productsMissingWeight(), getShippingSettings(), listCouriers()]);
  const uncovered = coverage.filter((c) => c.status !== 'OK').map((c) => c.state);
  const taken = (exceptId?: string) => Object.fromEntries(zones.filter((z) => z.isActive && z.id !== exceptId).flatMap((z) => z.states.map((s) => [s, z.name])));
  const takenCountries = (exceptId?: string) => Object.fromEntries(zones.filter((z) => z.isActive && z.id !== exceptId).flatMap((z) => z.countries.map((c) => [c, z.name])));
  const approvedActive = APPROVED_NIGERIA_ZONES.every((a) => zones.some((z) => z.isActive && z.name.toLowerCase() === a.name.toLowerCase() && z.rateMode === 'WEIGHT_BANDS' && z.baseFee?.toString() === String(a.baseFee) && z.estimate === a.estimate));
  const bandsText = settings.bands.map((b, i) => `${i === 0 ? '0' : `above ${settings.bands[i - 1].upToKg}`}–${b.upToKg} kg ×${b.multiplier}`).join(' · ');
  const sorted = [...zones].sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'DOMESTIC' ? -1 : 1));
  return (
    <>
      <PageHeader title="Shipping and delivery" description="Delivery fees depend on the destination zone and the parcel's chargeable weight: the greater of the actual weight and the volumetric weight (length × width × height ÷ divisor)." />
      <div className="mb-6 space-y-3">
        <Notice>Approved formula: <strong>fee = zone base fee × weight-band multiplier</strong> ({bandsText}; above {settings.bands[settings.bands.length - 1].upToKg} kg: manual quotation). If a destination has no active zone or fees, or a product has no weight, the customer sees “to be confirmed” or “quotation requested” and your team sends the fee before payment from the order page. The fee is charged once per order, however many parcels it ships in.</Notice>
        {uncovered.length > 0 && <Notice tone="warn">No active zone for {uncovered.length} state(s): {uncovered.join(', ')}.</Notice>}
        <div className="fk-card space-y-3" data-testid="approved-zones">
          <h2 className="text-lg font-semibold text-flicker-indigo">Approved Nigerian zones</h2>
          <TableWrap caption="Approved Nigerian zones">
            <thead><tr><th scope="col">Zone</th><th scope="col">States</th><th scope="col" className="text-right">Base fee</th><th scope="col">Estimate</th></tr></thead>
            <tbody className="divide-y divide-stone-100">
              {APPROVED_NIGERIA_ZONES.map((z) => <tr key={z.name}><td className="font-medium">{z.name}</td><td className="text-xs">{z.states.map((s) => (s === 'Federal Capital Territory' ? 'FCT' : s)).join(', ')}</td><td className="text-right tabular-nums">{formatMoney(z.baseFee)}</td><td>{z.estimate}</td></tr>)}
            </tbody>
          </TableWrap>
          {approvedActive && uncovered.length === 0 ? <p className="text-sm font-medium text-green-800">These zones are active at checkout. Express delivery stays off until it is confirmed.</p> : <ApplyApprovedZonesButton />}
        </div>
        <details className="fk-card" data-testid="state-coverage" open={uncovered.length > 0}>
          <summary className="cursor-pointer text-lg font-semibold text-flicker-indigo">{`State check: ${coverage.length - uncovered.length} of ${coverage.length} priced at checkout${uncovered.length ? ` · ${uncovered.length} without a rate` : ''}`}</summary>
          <p className="mt-2 text-sm text-stone-600">What checkout uses for each of the 36 states and the FCT (fee for a parcel up to {settings.bands[0]?.upToKg ?? 2} kg, in NGN).</p>
          <TableWrap caption="Delivery rate for each state">
            <thead><tr><th scope="col">State</th><th scope="col">Zone</th><th scope="col" className="text-right">Fee (NGN)</th><th scope="col">Estimate</th><th scope="col">Status</th></tr></thead>
            <tbody className="divide-y divide-stone-100">
              {coverage.map((c) => <tr key={c.state} data-status={c.status}><td className="font-medium">{c.state}</td><td>{c.zone ?? '—'}</td><td className="text-right tabular-nums">{c.fee !== null ? formatMoney(c.fee) : '—'}</td><td>{c.estimate ?? '—'}</td><td>{c.status === 'OK' ? <span className="text-green-800">Priced</span> : <span className="font-semibold text-red-700">{c.status === 'NO_ZONE' ? 'No active zone' : 'Zone has no fee'}</span>}</td></tr>)}
            </tbody>
          </TableWrap>
        </details>
        {missing.length > 0 && (
          <Notice tone="warn">
            {missing.length >= 20 ? 'At least 20' : missing.length} active product(s) have no weight, so their delivery fee is confirmed by hand:{' '}
            {missing.map((p, i) => <span key={p.id}>{i > 0 && ', '}{can(admin.role, 'products:manage') ? <Link className="fk-link" href={`/products/${p.id}`}>{p.name}</Link> : p.name}</span>)}.
          </Notice>
        )}
      </div>
      <section className="fk-card mb-6 space-y-4" aria-labelledby="settings">
        <h2 id="settings" className="text-lg font-semibold text-flicker-indigo">Weight bands and international delivery</h2>
        <ShippingSettingsForm initial={settings} />
      </section>
      <section className="fk-card mb-6 space-y-4" aria-labelledby="couriers">
        <div><h2 id="couriers" className="text-lg font-semibold text-flicker-indigo">Couriers</h2><p className="text-sm text-stone-600">Assigned to parcels on the order page. International couriers are offered to customers as an optional preference. A tracking page address lets customers follow their parcel.</p></div>
        {couriers.map((c) => <CourierForm key={c.id} initial={{ id: c.id, name: c.name, scope: c.scope, trackingUrlTemplate: c.trackingUrlTemplate ?? '', notes: c.notes ?? '', isActive: c.isActive }} />)}
        <div className="border-t border-stone-100 pt-4"><p className="mb-2 text-sm font-semibold text-flicker-indigo">Add a courier</p><CourierForm /></div>
      </section>
      <h2 className="mb-3 text-xl font-semibold text-flicker-indigo">Zones</h2>
      <div className="space-y-6">
        {sorted.map((z) => (
          <section key={z.id} className="fk-card space-y-4" aria-labelledby={`zone-${z.id}`} data-testid="shipping-zone">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id={`zone-${z.id}`} className="text-lg font-semibold text-flicker-indigo">{z.name} <span className="text-sm font-normal text-stone-500">{z.kind === 'INTERNATIONAL' ? z.countries.length === 0 ? 'International · all other countries' : `International · ${z.countries.slice(0, 4).map(countryName).join(', ')}${z.countries.length > 4 ? ` +${z.countries.length - 4}` : ''}` : `Nigeria · ${z.states.length} state(s)`}</span></h2>
              <div className="flex items-center gap-2 text-xs text-stone-600">
                <Badge value={z.isActive ? 'ACTIVE' : 'ARCHIVED'} label={z.isActive ? 'Active' : 'Inactive'} />
                {[1, 5].map((kg) => { const f = exampleFee(z, kg, settings.bands); return f !== null ? <span key={kg}>{kg} kg ≈ {formatMoney(f)}</span> : null; })}
                <span>Updated {formatDate(z.updatedAt)}{z.updatedByName ? ` by ${z.updatedByName}` : ''}</span>
              </div>
            </div>
            <ShippingZoneForm
              zoneId={z.id}
              takenStates={taken(z.id)}
              takenCountries={takenCountries(z.id)}
              initial={{ name: z.name, description: z.description ?? '', kind: z.kind, states: z.states, countries: z.countries, allOtherCountries: z.kind === 'INTERNATIONAL' && z.countries.length === 0, rateMode: z.rateMode, estimate: z.estimate ?? '', baseFee: z.baseFee?.toString() ?? '', perKgFee: z.perKgFee?.toString() ?? '', includedKg: z.includedKg.toString(), volumetricDivisor: String(z.volumetricDivisor), expressEnabled: z.expressEnabled, expressBaseFee: z.expressBaseFee?.toString() ?? '', expressEstimate: z.expressEstimate ?? '', isActive: z.isActive, sortOrder: String(z.sortOrder) }}
            />
          </section>
        ))}
        <section className="fk-card space-y-4" aria-labelledby="new-zone">
          <h2 id="new-zone" className="text-lg font-semibold text-flicker-indigo">Add a zone</h2>
          <ShippingZoneForm initial={emptyZone} takenStates={taken()} takenCountries={takenCountries()} />
        </section>
      </div>
    </>
  );
}
