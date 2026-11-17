import type { ApiManagerComboUsage } from '@/services/api';

export interface ComboUsageSummary {
  requests: number;
  success: number;
  failure: number;
  tokens: number;
  cost: number;
}

export function summarizeComboUsage(usage?: ApiManagerComboUsage): ComboUsageSummary {
  return {
    requests: (usage?.requests_ok ?? 0) + (usage?.requests_err ?? 0),
    success: usage?.requests_ok ?? 0,
    failure: usage?.requests_err ?? 0,
    tokens: (usage?.tokens_in ?? 0) + (usage?.tokens_out ?? 0),
    cost: usage?.cost_usd ?? 0,
  };
}
