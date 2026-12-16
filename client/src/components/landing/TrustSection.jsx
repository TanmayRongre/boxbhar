import React from 'react';
import SectionHeading from './SectionHeading';
import { TRUST_ITEMS } from './data';

export default function TrustSection() {
  return (
    <section id="trust" className="bg-[var(--paper-2)] border-y border-[var(--line)] py-16 sm:py-20 scroll-mt-16">
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <SectionHeading
          align="center"
          eyebrow="Trust & safety"
          title="Built so money moves only when cargo does"
          className="mb-10"
        />
        <div className="grid md:grid-cols-3 gap-6">
          {TRUST_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="bg-[var(--surface)] border border-[var(--line)] rounded-[var(--r)] p-6 space-y-3 shadow-sm transition-all duration-300 hover:shadow-md hover:-translate-y-0.5"
              >
                <span className="inline-flex w-11 h-11 items-center justify-center rounded-[var(--r)] bg-[var(--jade-wash)] text-[var(--jade)]">
                  <Icon className="w-5 h-5" aria-hidden="true" />
                </span>
                <h3 className="text-lg">{item.title}</h3>
                <p className="text-sm text-[var(--muted)] leading-relaxed">{item.desc}</p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
