import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check } from 'lucide-react';
import { ROLES } from './data';

const ACCENT_TEXT = {
  signal: 'text-[var(--signal)]',
  jade: 'text-[var(--jade)]'
};

function RoleCard({ role }) {
  const RoleIcon = role.icon;
  return (
    <div className="flex flex-col bg-[var(--surface)] border border-[var(--line)] rounded-[var(--r)] p-6">
      <div className="flex items-center gap-3">
        <span className={`inline-flex ${ACCENT_TEXT[role.accent] || ACCENT_TEXT.signal}`}>
          <RoleIcon className="w-5 h-5" aria-hidden="true" />
        </span>
        <span className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">{role.eyebrow}</span>
      </div>

      <h3 className="text-lg mt-3">{role.title}</h3>
      <p className="text-sm text-[var(--muted)] leading-relaxed mt-1.5">{role.summary}</p>

      <ul className="mt-4 space-y-2 flex-1">
        {role.points.map((point) => (
          <li key={point} className="flex items-start gap-2 text-sm text-[var(--ink-2)]">
            <Check className={`w-4 h-4 shrink-0 mt-0.5 ${ACCENT_TEXT[role.accent] || ACCENT_TEXT.signal}`} aria-hidden="true" />
            <span>{point}</span>
          </li>
        ))}
      </ul>

      <Link
        to={role.cta.to}
        className="group inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--ink)] hover:text-[var(--signal)] transition-colors mt-5"
      >
        {role.cta.label}
        <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
      </Link>
    </div>
  );
}

export default function ProblemSection() {
  return (
    <section id="problem" className="max-w-6xl mx-auto px-4 sm:px-6 py-16 sm:py-20 scroll-mt-20">
      <div className="max-w-2xl mb-10">
        <span className="text-xs font-h uppercase tracking-widest text-[var(--signal)]">The problem</span>
        <h2 className="text-2xl sm:text-3xl mt-2">Built for both sides of the truck</h2>
      </div>
      <div className="grid md:grid-cols-2 gap-6 items-stretch">
        {ROLES.map((role) => (
          <RoleCard key={role.id} role={role} />
        ))}
      </div>
    </section>
  );
}
