/** Series colors; CSS vars are defined on the analytics page root. */
export const SERIES_COLORS = [
  'var(--an-s1)',
  'var(--an-s2)',
  'var(--an-s3)',
  'var(--an-s4)',
  'var(--an-s5)',
  'var(--an-s6)',
];

export function compactNumber(value: number): string {
  if (!Number.isFinite(value)) return '0';
  return new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(
    value
  );
}

export function formatUsd(value: number): string {
  if (value === 0) return '$0';
  if (value < 0.01) return `$${value.toFixed(4)}`;
  return `$${value.toLocaleString(undefined, { maximumFractionDigits: 2, minimumFractionDigits: 2 })}`;
}
