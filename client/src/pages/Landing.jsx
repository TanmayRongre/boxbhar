import React from 'react';
import Navbar from '../components/layout/Navbar';
import Footer from '../components/layout/Footer';
import Hero from '../components/landing/Hero';
import V1ShipperFlow from '../components/V1ShipperFlow';
import ProblemSection from '../components/landing/ProblemSection';
import HowItWorks from '../components/landing/HowItWorks';
import FreightCalculator from '../components/landing/FreightCalculator';
import TrustSection from '../components/landing/TrustSection';
import FaqSection from '../components/landing/FaqSection';
import SupportChat from '../components/chat/SupportChat';

/**
 * Landing page — composition only.
 * All sections live in components/landing, layout chrome in
 * components/layout, and the support chat in components/chat.
 */
export default function Landing() {
  return (
    <div className="min-h-screen flex flex-col bg-[var(--paper)] text-[var(--ink)]">
      <Navbar />
      <main className="flex-1">
        <Hero />
        <section className="max-w-5xl mx-auto px-4 py-6">
          <V1ShipperFlow />
        </section>
        <ProblemSection />
        <HowItWorks />
        <FreightCalculator />
        <TrustSection />
        <FaqSection />
      </main>
      <Footer />
      <SupportChat />
    </div>
  );
}
