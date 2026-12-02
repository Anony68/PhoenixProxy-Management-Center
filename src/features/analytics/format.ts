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

export const RANGES = [
  { id: '1d', days: 1 },
  { id: '7d', days: 7 },
  { id: '14d', days: 14 },
  { id: '30d', days: 30 },
] as const;
export type RangeId = (typeof RANGES)[number]['id'];

function localDateKey(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

/** Parses a YYYY-MM-DD key as local midnight. */
export function parseDateKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** Local calendar days from `from` to `to` inclusive, as YYYY-MM-DD. */
export function dateKeysBetween(from: string, to: string): string[] {
  const out: string[] = [];
  const end = parseDateKey(to);
  for (
    let d = parseDateKey(from);
    d <= end;
    d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)
  ) {
    out.push(localDateKey(d));
  }
  return out;
}

/** Local calendar days covering the range, oldest first, as YYYY-MM-DD. */
export function dayKeys(days: number): string[] {
  const out: string[] = [];
  const now = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    out.push(`${d.getFullYear()}-${m}-${day}`);
  }
  return out;
}
