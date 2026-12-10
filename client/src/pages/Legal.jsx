import React from 'react';
import { Link } from 'react-router-dom';
import Logo from '../components/Logo';

export function Privacy({ theme, onToggleTheme }) {
  return (
    <LegalShell title="Privacy Policy" theme={theme} onToggleTheme={onToggleTheme}>
      <p className="text-xs text-[var(--muted)] mb-6">Last updated: [date] · Draft for legal review (DPDP Act, 2023)</p>
      <Section h="1. Data Controller">[business name, address and email]</Section>
      <Section h="2. Information We Collect">Mobile numbers for OTP authentication, business tax records (GSTIN, PAN, IEC), vehicle registration/RC/insurance documents, cargo photos, and location pins shared during trips.</Section>
      <Section h="3. Service Providers">Hosted with [list providers] for SMS OTP, payments, cloud database, and AI space estimation.</Section>
      <Section h="4. Retention">[Retention periods, including tax and transport record requirements]</Section>
      <Section h="5. Your Rights">Contact [email] to access, correct, or delete your personal data.</Section>
    </LegalShell>
  );
}

export function Terms({ theme, onToggleTheme }) {
  return (
    <LegalShell title="Terms of Service" theme={theme} onToggleTheme={onToggleTheme}>
      <p className="text-xs text-[var(--muted)] mb-6">Last updated: [date] · Draft for legal review</p>
      <Section h="1. Marketplace Role">BoxBhar is a B2B digital marketplace connecting verified traders/exporters with verified logistics service providers (LSPs), not a common carrier.</Section>
      <Section h="2. Slot Token & Refunds">[refund terms] · 25% slot token locks space for 15 minutes; [Settlement and dispute terms].</Section>
      <Section h="3. Weight Variance & Disputes">Up to ±20% variance adjusts the 75% balance automatically; variances above 20% are reviewed by BoxBhar Ops. [Escalation and liability terms].</Section>
      <Section h="4. Liability & Insurance">[Limitation of liability, insurance and claims terms]</Section>
      <Section h="5. Updates">[How you will be notified]</Section>
    </LegalShell>
  );
}

function Section({ h, children }) {
  return (
    <div className="mb-5">
      <h2 className="text-lg mb-1">{h}</h2>
      <p className="text-sm text-[var(--ink-2)] leading-relaxed">{children}</p>
    </div>
  );
}

function LegalShell({ title, theme, onToggleTheme, children }) {
  return (
    <div className="min-h-screen bg-[var(--paper)] text-[var(--ink)]">
      <header className="sticky top-0 z-40 glass-nav">
        <div className="max-w-4xl mx-auto px-4 h-14 flex items-center justify-between">
          <Link to="/" className="text-[var(--on-steel)]"><Logo className="h-7 w-auto" /></Link>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onToggleTheme} className="px-2.5 py-1 rounded text-xs font-semibold text-[var(--on-steel)] border border-white/20 cursor-pointer">
              {theme === 'dark' ? 'Light' : 'Dark'}
            </button>
            <Link to="/app" className="px-3 py-1 rounded text-xs font-semibold bg-[var(--signal)] text-white">Open app</Link>
          </div>
        </div>
      </header>
      <main className="max-w-3xl mx-auto px-4 py-10">
        <div className="bg-[var(--surface)] border border-[var(--line)] rounded p-6 sm:p-8">
          <h1 className="text-3xl mb-2">{title}</h1>
          {children}
        </div>
      </main>
    </div>
  );
}
