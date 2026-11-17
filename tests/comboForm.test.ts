import { describe, expect, test } from 'bun:test';
import {
  comboCanSubmit,
  comboStrategyLabelKey,
} from '../src/features/routing/comboBuilder';

describe('comboCanSubmit', () => {
  test('false when no members', () => {
    expect(comboCanSubmit([])).toBe(false);
  });

  test('false when members lack model', () => {
    expect(comboCanSubmit([{ model: '  ', credential: '', weight: 1, priority: 0 }])).toBe(false);
  });

  test('true when at least one member has model', () => {
    expect(
      comboCanSubmit([
        { model: 'gpt-5', credential: '', weight: 1, priority: 0 },
        { model: '', credential: 'x', weight: 1, priority: 0 },
      ])
    ).toBe(true);
  });
});

describe('comboStrategyLabelKey', () => {
  test('maps strategy ids to i18n keys', () => {
    expect(comboStrategyLabelKey('priority')).toBe('api_manager.combos.strategy_priority');
    expect(comboStrategyLabelKey('round-robin')).toBe('api_manager.combos.strategy_round_robin');
    expect(comboStrategyLabelKey('cost-optimized')).toBe(
      'api_manager.combos.strategy_cost_optimized'
    );
  });
});
