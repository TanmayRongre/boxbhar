import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { inr } from '../../lib/api';

const FIELDS = [
  ['len', 'Length (cm)'],
  ['wid', 'Width (cm)'],
  ['hei', 'Height (cm)'],
  ['qty', 'Boxes'],
  ['kg', 'Weight (kg)'],
  ['rateKg', '₹ / kg'],
  ['rateCbm', '₹ / CBM']
];

/**
 * Compact freight estimator. Deliberately low-key: one quiet card with
 * all inputs inline and a single-line estimate, instead of a showcase.
 * Math is unchanged — volumetric weight = L × W × H ÷ 6000 per box.
 */
export default function FreightCalculator() {
  const [sim, setSim] = useState({ len: 50, wid: 40, hei: 35, qty: 12, kg: 180, rateKg: 5, rateCbm: 1200 });

  const volKg = ((sim.len * sim.wid * sim.hei) / 6000) * sim.qty;
  const cbm = ((sim.len * sim.wid * sim.hei) / 1e6) * sim.qty;
  const chargeable = Math.max(sim.kg, volKg);
  const byVol = volKg > sim.kg && sim.rateCbm > 0;
  const base = byVol ? cbm * sim.rateCbm : chargeable * sim.rateKg;
  const gst = base * 0.18;
  const total = base + gst;
  const token25 = total * 0.25;

  const set = (k) => (e) => setSim((s) => ({ ...s, [k]: Math.max(0, Number(e.target.value)) }));

  return (
    <section id="calc" className="max-w-6xl mx-auto px-4 sm:px-6 py-16 sm:py-20 scroll-mt-20">
      <div className="bg-[var(--surface)] border border-[var(--line)] rounded-[var(--r)] p-6 sm:p-7">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
          <h2 className="text-lg">
            Indicative estimate{' '}
            <span className="text-sm font-normal text-[var(--muted)]">· volumetric weight = L × W × H ÷ 6000</span>
          </h2>
          <p className="text-xs text-[var(--muted)]">
            {cbm.toFixed(2)} CBM · {volKg.toFixed(1)} volumetric kg · billed by {byVol ? 'volume' : 'weight'}
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3.5 mt-5">
          {FIELDS.map(([k, label]) => (
            <div key={k}>
              <label htmlFor={`calc-${k}`} className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)] mb-1">
                {label}
              </label>
              <input
                id={`calc-${k}`}
                type="number"
                min="0"
                step="any"
                inputMode="decimal"
                className="bb-input num !min-h-[36px] !py-1.5 text-sm"
                value={sim[k]}
                onChange={set(k)}
              />
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-[var(--line)] mt-6 pt-5 text-sm">
          <span className="text-[var(--muted)]">
            Freight {inr(base)} + GST {inr(gst)} ={' '}
            <strong className="text-[var(--ink)] num">{inr(total)}</strong>
          </span>
          <span className="text-[var(--muted)]">
            Token due now <strong className="text-[var(--jade)] num">{inr(token25)}</strong>
          </span>
          <Link
            to="/app"
            className="group inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--signal)] hover:text-[var(--signal-2)] transition-colors ml-auto"
          >
            Book truck space
            <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
          </Link>
        </div>
        <p className="text-[11px] text-[var(--muted)] mt-2">
          Indicative only: rates are entered by you and not a quotation. Chargeable weight is the higher of actual and volumetric
          weight; the real price comes from the transporter&apos;s published trip rate and the balance is due after verified loading.
        </p>
      </div>
    </section>
  );
}
