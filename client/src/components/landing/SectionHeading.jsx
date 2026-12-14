import React from 'react';

/**
 * Shared heading block for landing sections: eyebrow label + title + optional intro.
 * `align` = 'left' | 'center'
 */
export default function SectionHeading({ eyebrow, eyebrowClass = 'text-[var(--signal)]', title, intro, align = 'left', className = '' }) {
  const centered = align === 'center';
  return (
    <div className={`${centered ? 'text-center mx-auto' : ''} max-w-2xl ${className}`}>
      {eyebrow && (
        <span className={`text-xs font-h uppercase tracking-widest ${eyebrowClass}`}>{eyebrow}</span>
      )}
      <h2 className="text-3xl mt-2 leading-tight">{title}</h2>
      {intro && <p className="text-sm text-[var(--ink-2)] leading-relaxed mt-3">{intro}</p>}
    </div>
  );
}
