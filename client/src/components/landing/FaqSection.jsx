import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import SectionHeading from './SectionHeading';
import { FAQS } from './data';

/**
 * FAQ accordion that opens on hover (and on keyboard focus) and closes
 * when the pointer leaves. Clicking pins an item open — handy on touch
 * devices and for re-reading an answer hands-free.
 */
export default function FaqSection() {
  const [hovered, setHovered] = useState(null);
  const [pinned, setPinned] = useState(null);
  const openIndex = hovered !== null ? hovered : pinned;

  const togglePin = (idx) => setPinned((p) => (p === idx ? null : idx));

  return (
    <section id="faq" className="max-w-4xl mx-auto px-4 sm:px-6 py-16 sm:py-20 w-full scroll-mt-20">
      <SectionHeading
        align="center"
        eyebrow="FAQ"
        title="Frequently asked questions"
        intro="Hover a question to reveal its answer — on mobile, tap to open. Click to pin an answer open."
        className="mb-8"
      />

      <div className="space-y-3">
        {FAQS.map(([q, a], idx) => {
          const open = openIndex === idx;
          return (
            <div
              key={q}
              onMouseEnter={() => setHovered(idx)}
              onMouseLeave={() => setHovered(null)}
              onFocus={() => setHovered(idx)}
              onBlur={() => setHovered(null)}
              className={`bg-[var(--surface)] border rounded-[var(--r)] overflow-hidden transition-all duration-300 ${
                open ? 'border-[var(--signal)]/50 shadow-md' : 'border-[var(--line)] hover:border-[var(--line-2)] hover:shadow-sm'
              }`}
            >
              <button
                type="button"
                onClick={() => togglePin(idx)}
                aria-expanded={open}
                aria-controls={`faq-panel-${idx}`}
                className="w-full px-5 sm:px-6 py-4 sm:py-5 text-left flex items-center gap-4 cursor-pointer"
              >
                <span
                  className={`font-h text-sm num shrink-0 transition-colors ${open ? 'text-[var(--signal)]' : 'text-[var(--muted)]'}`}
                  aria-hidden="true"
                >
                  {String(idx + 1).padStart(2, '0')}
                </span>
                <span className="font-h text-base flex-1">{q}</span>
                <span
                  className={`inline-flex w-8 h-8 shrink-0 items-center justify-center rounded-full border transition-all duration-300 ${
                    open
                      ? 'rotate-180 bg-[var(--signal)] border-[var(--signal)] text-white'
                      : 'border-[var(--line)] text-[var(--muted)]'
                  }`}
                  aria-hidden="true"
                >
                  <ChevronDown className="w-4 h-4" />
                </span>
              </button>

              <div
                id={`faq-panel-${idx}`}
                className={`grid transition-all duration-300 ease-out ${
                  open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                }`}
              >
                <div className="overflow-hidden">
                  <p className="px-5 sm:px-6 pb-5 pl-[52px] sm:pl-[60px] text-sm text-[var(--ink-2)] leading-relaxed">{a}</p>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
