/** Combos whose limits can be edited: the allowed list, or every combo for "*". */
export function limitCombos(allowed: string[], options: string[]): string[] {
  const ids = allowed.includes('*') ? options : allowed;
  return [...new Set(ids.filter((id) => id && id !== '*'))];
}

/**
 * Parses a daily token limit. Empty means unlimited; spaces, dots, and commas are accepted as
 * thousands separators so pasted values such as "157.124.689" work.
 */
export function parseComboLimit(raw: string): { ok: true; value: number | null } | { ok: false } {
  const text = raw.trim().replace(/[\u00a0\u202f]/g, ' ');
  if (!text) return { ok: true, value: null };
  if (!/^\d+$/.test(text) && !/^\d{1,3}([., ])\d{3}(?:\1\d{3})*$/.test(text)) {
    return { ok: false };
  }
  const value = Number(text.replace(/[., ]/g, ''));
  if (!Number.isSafeInteger(value)) return { ok: false };
  return { ok: true, value: value > 0 ? value : null };
}

export function formatComboLimit(value: number, locale: string): string {
  return new Intl.NumberFormat(locale, { numberingSystem: 'latn' }).format(value);
}

export interface ComboBoost {
  percent: number;
  expires_at: string;
}

export const COMBO_BOOST_PERCENTS = [30, 50] as const;

/** Mirrors usage.BoostedComboLimit: the limit raised by percent, rounded down. */
export function boostedComboLimit(limit: number, percent: number): number {
  return limit + Math.floor(limit / 100) * percent + Math.floor(((limit % 100) * percent) / 100);
}

export interface ComboUsageRow {
  id: string;
  used: number;
  /** Limit enforced today, including an active boost; null when unlimited. */
  limit: number | null;
  /** Key override, else the combo default; null when unlimited. */
  baseLimit: number | null;
  custom: boolean;
  boost: ComboBoost | null;
}

/** Combos with a limit, usage today, or key access; key overrides win over combo defaults. */
export function comboUsageRows(
  combos: string[],
  limits: Record<string, number> | undefined,
  defaults: Record<string, number>,
  used: Record<string, number>,
  boosts: Record<string, ComboBoost> | undefined
): ComboUsageRow[] {
  const has = (map: Record<string, unknown> | undefined, id: string) =>
    !!map && Object.prototype.hasOwnProperty.call(map, id);
  const custom = (id: string) => has(limits, id) && (limits?.[id] ?? 0) > 0;
  return [...new Set([...Object.keys(limits ?? {}), ...Object.keys(used), ...combos])].map((id) => {
    const fallback = has(defaults, id) && defaults[id] > 0 ? defaults[id] : null;
    const baseLimit = custom(id) ? (limits?.[id] ?? null) : fallback;
    const boost = baseLimit !== null && has(boosts, id) ? (boosts?.[id] ?? null) : null;
    return {
      id,
      used: has(used, id) ? used[id] : 0,
      limit: baseLimit !== null && boost ? boostedComboLimit(baseLimit, boost.percent) : baseLimit,
      baseLimit,
      custom: custom(id),
      boost,
    };
  });
}

/** A key PATCH replaces the entire map, including entries hidden by the allowed-combo filter. */
export function comboLimitBody(limits: Record<string, string>): Record<string, number> | null {
  const entries: [string, number][] = [];
  for (const [id, raw] of Object.entries(limits)) {
    const parsed = parseComboLimit(raw);
    if (!parsed.ok) return null;
    if (parsed.value !== null) entries.push([id, parsed.value]);
  }
  return Object.fromEntries(entries);
}
