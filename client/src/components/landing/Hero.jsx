import React from 'react';
import { useNavigate } from 'react-router-dom';
import SpecularButton from '../SpecularButton';
import TruckVisualizer from './TruckVisualizer';
import { HERO_STATS } from './data';

export default function Hero() {
  const navigate = useNavigate();
  return (
    <section id="top" className="relative overflow-hidden bg-[var(--steel)] text-[var(--on-steel)] border-b border-[var(--line-inv)]">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[580px]"
        style={{
          background:
            'radial-gradient(115% 88% at 50% 0%, rgba(6, 10, 15, 0.88) 0%, rgba(9, 15, 22, 0.58) 54%, rgba(22, 34, 44, 0) 100%)'
        }}
      />
      <div className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 pt-28 pb-16 sm:pt-32 sm:pb-20 flex flex-col items-center gap-10">
        <div className="max-w-3xl mx-auto text-center flex flex-col items-center space-y-5">
          <span className="inline-block text-xs font-h uppercase tracking-widest px-3.5 py-1 rounded-full bg-[var(--signal)]/20 text-[var(--signal-2)] border border-[var(--signal)]/40">
            Western Maharashtra → JNPT &amp; Pipavav
          </span>
          <h1 className="text-4xl sm:text-5xl lg:text-6xl leading-[1.06] text-white">
            Share trucks. Book only the kg or CBM your cargo takes.
          </h1>
          <p className="text-base sm:text-lg text-[var(--on-steel-mut)] max-w-2xl leading-relaxed">
            Stop paying for a full 14-foot Eicher when you only have 18 cartons. Lock verified deck space in 60 seconds with a 25% token, e-Way bill verification, and QR lorry receipt.
          </p>
          <div className="flex flex-wrap justify-center gap-4 pt-2">
            <SpecularButton
              size="md"
              radius={12}
              tint="#FF6A3D"
              tintOpacity={0.85}
              textColor="#ffffff"
              lineColor="#FF8A64"
              baseColor="#C63A12"
              onClick={() => navigate('/app')}
            >
              Find truck space →
            </SpecularButton>
            <SpecularButton
              size="md"
              radius={12}
              tint="#ffffff"
              tintOpacity={0.04}
              textColor="#f5f5f5"
              lineColor="#ffffff"
              baseColor="#525252"
              onClick={() => navigate('/app')}
            >
              List empty truck space
            </SpecularButton>
          </div>
          <div className="grid grid-cols-3 gap-6 sm:gap-10 pt-5 border-t border-white/10 w-full max-w-lg">
            {HERO_STATS.map((s) => (
              <div key={s.label}>
                <div className="text-2xl font-h text-white num">{s.value}</div>
                <div className="text-xs text-[var(--on-steel-mut)]">{s.label}</div>
              </div>
            ))}
          </div>
        </div>

        <TruckVisualizer />
      </div>
    </section>
  );
}
