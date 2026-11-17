import { describe, expect, test } from 'bun:test';
import { summarizeComboUsage } from '../src/features/routing/comboUsage';

describe('summarizeComboUsage', () => {
  test('returns zeroes when no traffic was recorded', () => {
    expect(summarizeComboUsage()).toEqual({
      requests: 0,
      success: 0,
      failure: 0,
      tokens: 0,
      cost: 0,
    });
  });

  test('combines requests and token directions', () => {
    expect(
      summarizeComboUsage({
        requests_ok: 8,
        requests_err: 2,
        tokens_in: 120,
        tokens_out: 45,
        cost_usd: 0.125,
      })
    ).toEqual({ requests: 10, success: 8, failure: 2, tokens: 165, cost: 0.125 });
  });
});
