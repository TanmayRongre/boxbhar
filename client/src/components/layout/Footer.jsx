import React from 'react';
import { Link } from 'react-router-dom';

export default function Footer() {
  return (
    <footer className="mt-auto bg-[var(--steel)] text-[var(--on-steel-mut)] border-t border-[var(--line-inv)] py-8">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-wrap justify-between items-center gap-4 text-xs">
        <span>© {new Date().getFullYear()} BoxBhar · Western Maharashtra Road-Freight Marketplace</span>
        <div className="flex gap-4">
          <Link to="/privacy" className="hover:text-white">Privacy</Link>
          <Link to="/terms" className="hover:text-white">Terms</Link>
          <Link to="/driver" className="hover:text-white">Driver</Link>
          <Link to="/team" className="hover:text-white">Team</Link>
        </div>
      </div>
    </footer>
  );
}
