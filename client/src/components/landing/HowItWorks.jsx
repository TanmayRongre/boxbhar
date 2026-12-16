import React, { useEffect, useRef, useState } from 'react';
import { HOW_STEPS } from './data';

const NODES = [
  [110, 45, 0],
  [365, 45, 0.28],
  [635, 45, 0.56],
  [890, 45, 0.84]
];

/** Scroll-driven pinned "snake" timeline: 01 → 04 lights up as you scroll. */
export default function HowItWorks() {
  const [progress, setProgress] = useState(0);
  const ref = useRef(null);

  useEffect(() => {
    const onScroll = () => {
      if (!ref.current) return;
      const rect = ref.current.getBoundingClientRect();
      const total = Math.max(1, rect.height - window.innerHeight);
      setProgress(Math.min(1, Math.max(0, -rect.top / total)));
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <section id="how" ref={ref} className="relative bg-[var(--paper-2)] border-y border-[var(--line)] min-h-[220vh]">
      <div className="sticky top-16 min-h-[calc(100vh-4rem)] flex items-center py-12">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 w-full">
          <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
            <div>
              <span className="text-xs font-h uppercase tracking-widest text-[var(--signal)]">Step by step</span>
              <h2 className="text-3xl mt-1">How BoxBhar works</h2>
            </div>
            <span className="text-xs text-[var(--muted)]">
              Scroll to trace 01 → 04 ({Math.round(progress * 100)}%)
            </span>
          </div>

          {/* Snake SVG connector (desktop) */}
          <div className="hidden lg:block relative mb-6">
            <svg viewBox="0 0 1000 90" className="w-full h-20 overflow-visible" aria-hidden="true">
              <path
                d="M 110 45 C 200 10, 270 80, 365 45 C 460 10, 540 80, 635 45 C 730 10, 800 80, 890 45"
                fill="none"
                stroke="var(--line-2)"
                strokeWidth="3"
                strokeDasharray="6 6"
              />
              <path
                d="M 110 45 C 200 10, 270 80, 365 45 C 460 10, 540 80, 635 45 C 730 10, 800 80, 890 45"
                fill="none"
                stroke="var(--signal)"
                strokeWidth="4"
                strokeLinecap="round"
                pathLength="100"
                strokeDasharray="100"
                strokeDashoffset={100 - progress * 100}
                style={{ transition: 'stroke-dashoffset 80ms linear' }}
              />
              {NODES.map(([cx, cy, thresh], idx) => {
                const active = progress >= thresh;
                return (
                  <circle
                    key={idx}
                    cx={cx}
                    cy={cy}
                    r={active ? 10 : 7}
                    fill={active ? 'var(--signal)' : 'var(--surface)'}
                    stroke={active ? 'var(--signal)' : 'var(--line-2)'}
                    strokeWidth="3"
                    style={{ transition: 'all 250ms ease' }}
                  />
                );
              })}
            </svg>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {HOW_STEPS.map((step, idx) => {
              const active = progress >= idx * 0.25;
              const Icon = step.icon;
              return (
                <div
                  key={step.n}
                  className={`bg-[var(--surface)] border rounded-[var(--r)] p-5 space-y-2 transition-all duration-500 ${
                    active
                      ? 'opacity-100 translate-y-0 scale-100 border-[var(--signal)]/60 shadow-lg'
                      : 'opacity-20 translate-y-6 scale-95 border-[var(--line)]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`inline-flex w-8 h-8 items-center justify-center rounded-[var(--r)] text-xs font-h transition-colors ${
                        active ? 'bg-[var(--signal)] text-[var(--on-signal)]' : 'bg-[var(--steel)] text-[var(--on-signal)]/70'
                      }`}
                    >
                      {step.n}
                    </span>
                    <Icon className={`w-5 h-5 transition-colors ${active ? 'text-[var(--signal)]' : 'text-[var(--muted)]'}`} aria-hidden="true" />
                  </div>
                  <h3 className="text-base pt-1">{step.title}</h3>
                  <p className="text-sm text-[var(--muted)] leading-relaxed">{step.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
