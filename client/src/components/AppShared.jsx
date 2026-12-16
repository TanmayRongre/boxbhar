import React from 'react';

export function CapBars({ freeKg, totalKg, freeCbm, totalCbm }) {
  const pk = totalKg ? Math.min(100, Math.round(((totalKg - freeKg) / totalKg) * 100)) : 0;
  const pc = totalCbm ? Math.min(100, Math.round(((totalCbm - freeCbm) / totalCbm) * 100)) : 0;
  return (
    <div className="grid sm:grid-cols-2 gap-3 my-3">
      <div>
        <div className="flex justify-between text-xs mb-1">
          <span className="text-[var(--muted)]">Weight free</span>
          <strong className="num">{freeKg} / {totalKg} kg</strong>
        </div>
        <div className="h-2 rounded-full bg-[var(--surface-2)] overflow-hidden">
          <div className="h-full bg-[var(--jade)]" style={{ width: `${100 - pk}%` }} />
        </div>
      </div>
      <div>
        <div className="flex justify-between text-xs mb-1">
          <span className="text-[var(--muted)]">Volume free</span>
          <strong className="num">{freeCbm} / {totalCbm} CBM</strong>
        </div>
        <div className="h-2 rounded-full bg-[var(--surface-2)] overflow-hidden">
          <div className="h-full bg-[var(--signal)]" style={{ width: `${100 - pc}%` }} />
        </div>
      </div>
    </div>
  );
}

export function RouteLine({ stops = [], origin, dest }) {
  const list = [origin, ...(Array.isArray(stops) ? stops : []), dest].filter(Boolean);
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm font-h my-2">
      {list.map((s, idx) => (
        <React.Fragment key={idx}>
          <span className={idx === 0 || idx === list.length - 1 ? 'text-[var(--ink)]' : 'text-[var(--muted)] text-xs'}>
            {typeof s === 'string' ? s : s?.hub || ''}
          </span>
          {idx < list.length - 1 && <span className="text-[var(--signal)]">→</span>}
        </React.Fragment>
      ))}
    </div>
  );
}

export function Badge({ tone = 'default', children }) {
  const cls =
    tone === 'g'
      ? 'bg-[var(--jade-wash)] text-[var(--jade)]'
      : tone === 'o'
      ? 'bg-[var(--amber-wash)] text-[var(--amber)]'
      : tone === 'r'
      ? 'bg-[var(--alarm-wash)] text-[var(--alarm)]'
      : 'bg-[var(--surface-2)] text-[var(--ink-2)]';
  return <span className={`inline-block px-2 py-0.5 rounded text-[11px] font-semibold ${cls}`}>{children}</span>;
}

// Loading placeholder: holds the layout steady so data does not pop in.
export function Skeleton({ className = '' }) {
  return <div aria-hidden="true" className={`bb-skel ${className}`} />;
}

// Row-shaped placeholder for lists of cards (ops board, partner jobs, pricing...).
export function SkeletonList({ rows = 3, lines = 2, className = '' }) {
  return (
    <div className={`space-y-2 ${className}`} role="status" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="p-4 rounded-[var(--r)] border border-[var(--line)] bg-[var(--surface)] space-y-2">
          <div className="flex items-center justify-between gap-3">
            <Skeleton className="h-3.5 w-1/3" />
            <Skeleton className="h-5 w-16" />
          </div>
          {Array.from({ length: lines }, (_, j) => (
            <Skeleton key={j} className={`h-3 ${j % 2 ? 'w-2/5' : 'w-2/3'}`} />
          ))}
        </div>
      ))}
    </div>
  );
}
