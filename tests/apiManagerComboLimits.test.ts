import { describe, expect, test } from 'bun:test';
import {
  comboLimitBody,
  boostedComboLimit,
  comboUsageRows,
  formatComboLimit,
  limitCombos,
  parseComboLimit,
} from '../src/features/apiManager/comboLimits';

describe('combo token limits', () => {
  test('uses key overrides before combo defaults and applies active boosts', () => {
    const boost = { percent: 30, expires_at: '2026-12-10T17:00:00Z' };
    expect(
      comboUsageRows(
        ['new', 'coding', 'shared'],
        { analysis: 1000, coding: 50 },
        { coding: 80, shared: 200, other: 9 },
        { coding: 60, other: 5 },
        { coding: boost, shared: { percent: 50, expires_at: boost.expires_at }, new: boost }
      )
    ).toEqual([
      { id: 'analysis', used: 0, limit: 1000, baseLimit: 1000, custom: true, boost: null },
      { id: 'coding', used: 60, limit: 65, baseLimit: 50, custom: true, boost },
      {
        id: 'other',
        used: 5,
        limit: 9,
        baseLimit: 9,
        custom: false,
        boost: null,
      },
      { id: 'new', used: 0, limit: null, baseLimit: null, custom: false, boost: null },
      {
        id: 'shared',
        used: 0,
        limit: 300,
        baseLimit: 200,
        custom: false,
        boost: { percent: 50, expires_at: boost.expires_at },
      },
    ]);
    expect(comboUsageRows([], undefined, {}, {}, undefined)).toEqual([]);
    expect(boostedComboLimit(Number.MAX_SAFE_INTEGER, 50)).toBeGreaterThan(Number.MAX_SAFE_INTEGER);
  });

  test('lists allowed combos once and expands the wildcard', () => {
    expect(limitCombos(['analysis', 'analysis', '*'], ['coding', 'analysis'])).toEqual([
      'coding',
      'analysis',
    ]);
    expect(limitCombos(['analysis', ''], ['coding'])).toEqual(['analysis']);
  });

  test('accepts grouped whole numbers and treats empty or zero as unlimited', () => {
    expect(parseComboLimit('157.124.689')).toEqual({ ok: true, value: 157124689 });
    expect(parseComboLimit('157,124,689')).toEqual({ ok: true, value: 157124689 });
    expect(parseComboLimit('157 124 689')).toEqual({ ok: true, value: 157124689 });
    expect(parseComboLimit('1.5').ok).toBe(false);
    expect(parseComboLimit('1,5').ok).toBe(false);
    expect(parseComboLimit('1.000,000').ok).toBe(false);
    expect(parseComboLimit(' ')).toEqual({ ok: true, value: null });
    expect(parseComboLimit('0')).toEqual({ ok: true, value: null });
    expect(parseComboLimit('-1').ok).toBe(false);
    expect(parseComboLimit('1e6').ok).toBe(false);
    expect(parseComboLimit('9007199254740993').ok).toBe(false);
  });

  test('preserves saved entries when they are hidden by the editor', () => {
    expect(comboLimitBody({ analysis: '1.000', old: '9', coding: '', zero: '0' })).toEqual({
      analysis: 1000,
      old: 9,
    });
    expect(comboLimitBody({ analysis: 'abc' })).toBeNull();
    expect(Object.getPrototypeOf(comboLimitBody({ ['__proto__']: '1' }))).toBe(Object.prototype);
    expect(comboLimitBody({ ['__proto__']: '1' })).toHaveProperty('__proto__', 1);
    expect(formatComboLimit(1000000, 'vi-VN')).toBe('1.000.000');
  });
});
