import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import Logo from '../Logo';
import { NAV_LINKS } from '../landing/data';

export default function Navbar({ rightSlot, subNav, showCta = true }) {
  const { pathname } = useLocation();
  const isHome = pathname === '/';
  const [navOpen, setNavOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const headerPos = isHome ? 'fixed top-0 left-0 right-0' : 'sticky top-0';
  const headerBg = isHome && !scrolled
    ? 'bg-[var(--steel)]/40 backdrop-blur-md border-b border-white/10'
    : 'glass-nav';

  return (
    <header className={`${headerPos} z-50 transition-colors duration-200 ${headerBg}`}>
      <div className="w-full px-4 sm:px-8 h-16 flex items-center justify-between gap-4">
        <Link to="/" className="text-[var(--on-steel)] inline-flex items-center" aria-label="BoxBhar home">
          <Logo className="h-8 sm:h-9 w-auto" />
        </Link>

        {isHome && (
          <nav className="hidden md:flex items-center gap-1 text-sm font-semibold text-[var(--on-steel-mut)]" aria-label="Sections">
            {NAV_LINKS.map((link) => (
              <a key={link.href} href={link.href} className="px-3 py-2 rounded hover:text-white hover:bg-white/10 transition">
                {link.label}
              </a>
            ))}
          </nav>
        )}

        <div className="flex items-center gap-2">
          {rightSlot}
          {showCta && isHome && (
            <Link
              to="/app"
              className="px-3.5 py-1.5 rounded text-xs sm:text-sm font-semibold bg-[var(--signal)] hover:bg-[var(--signal-2)] text-white transition"
            >
              Log in
            </Link>
          )}
          {isHome && (
            <button
              type="button"
              onClick={() => setNavOpen((v) => !v)}
              className="md:hidden px-2.5 py-1.5 rounded text-white border border-white/20 cursor-pointer inline-flex items-center justify-center"
              aria-label={navOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={navOpen}
            >
              {navOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          )}
        </div>
      </div>

      {subNav}

      {isHome && navOpen && (
        <div className="md:hidden px-4 pb-3 flex flex-col gap-1 text-sm font-medium text-[var(--on-steel)] border-t border-white/10 bg-[var(--steel)]/95 backdrop-blur-md">
          {NAV_LINKS.map((link) => (
            <a key={link.href} href={link.href} onClick={() => setNavOpen(false)} className="py-2">
              {link.label}
            </a>
          ))}
        </div>
      )}
    </header>
  );
}
