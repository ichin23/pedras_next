import * as React from 'react';
import { formatCertificateCode } from '@/lib/damm/damm';

export interface StoneEdgeStampProps {
  code: string;
  label?: string;
  validDamm?: boolean;
  className?: string;
}

/**
 * Signature visual component representing the ink-stamped 1 cm quartzite slab edge.
 */
export function StoneEdgeStamp({
  code,
  label = 'Borda 1 cm · Damm',
  validDamm = true,
  className = '',
}: StoneEdgeStampProps) {
  const formatted = formatCertificateCode(code);

  return (
    <div
      className={`relative overflow-hidden rounded-[8px] border border-[var(--stone-border-strong)] bg-[#f1ece0] px-4 py-3 text-[var(--foreground)] shadow-[inset_0_1px_0_rgba(255,255,255,0.65)] ${className}`}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-[#1f1b16]/5"
      />
      <div className="relative flex flex-wrap items-center justify-between gap-3">
        <span className="font-mono text-lg font-medium tracking-[0.14em] tabular-nums text-[var(--foreground)] sm:text-xl">
          {formatted}
        </span>
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--stone-secondary)]">
          <span
            aria-hidden="true"
            className={`h-2 w-2 rounded-full ${
              validDamm ? 'bg-[var(--stone-emerald)]' : 'bg-[var(--status-red)]'
            }`}
          />
          {label}
        </span>
      </div>
    </div>
  );
}
