import React from 'react';

export function Toast({ message }) {
  if (!message) return null;
  return (
    <div
      role="status"
      className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded bg-[var(--steel)] text-[var(--on-steel)] text-sm font-medium border border-[var(--line-inv)] shadow-xl"
    >
      {message}
    </div>
  );
}

export function Modal({ open, onClose, wide, children }) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        className={`w-full ${wide ? 'max-w-2xl' : 'max-w-md'} bg-[var(--surface)] text-[var(--ink)] border border-[var(--line)] rounded p-5 shadow-2xl max-h-[90vh] overflow-y-auto`}
      >
        {children}
      </div>
    </div>
  );
}
