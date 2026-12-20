/**
 * API Manager combos client.
 *
 * Mirrors the backend JSON of internal/api/handlers/management/combos.go
 * (comboResponse, DryRunCombo) and internal/combo/types.go.
 * Uses RELATIVE paths; apiClient prepends the /v8/management prefix.
 */

import { apiClient } from './client';

/** Combo strategy values, mirrors internal/combo/types.go constants. */
export const COMBO_STRATEGIES = [
  'priority',
  'round-robin',
  'weighted',
  'failover',
  'fill-first',
  'least-used',
  'cost-optimized',
] as const;

/** Mirrors combo.Slugify: "Coding Medium (Cursor)" becomes "coding-medium-cursor". */
export const slugifyComboName = (name: string): string =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9.]+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '');

export type ComboStrategy = (typeof COMBO_STRATEGIES)[number];

/** Mirrors combo.Member. */
export interface ComboMember {
  model: string;
  weight: number;
  credential: string;
  priority: number;
}

/** Mirrors combo.Options. */
export interface ComboOptions {
  sticky_round_robin_limit: number;
  skip_cooldown: boolean;
  cost_basis: string;
  /** Account pick for members without a pinned credential; '' follows routing.strategy. */
  credential_strategy?: '' | 'round-robin' | 'fill-first' | 'most-quota' | 'weighted';
  /** Fail over when a tool turn is answered with a short summary and no tool call. */
  stall_failover?: boolean;
  /** Default daily token limit per key; zero or omitted means unlimited. */
  daily_token_limit?: number;
}

export interface ApiManagerComboRecentRequest {
  time: string;
  success: number;
  failed: number;
}

export interface ApiManagerComboUsage {
  requests_ok: number;
  requests_err: number;
  tokens_in: number;
  tokens_out: number;
  cost_usd: number;
  recent_requests?: ApiManagerComboRecentRequest[];
}

/** Mirrors comboResponse in combos.go. */
export interface ApiManagerCombo {
  id: string;
  name: string;
  strategy: string;
  enabled: boolean;
  members: ComboMember[];
  options: ComboOptions;
  created_at: string;
  updated_at: string;
  usage?: ApiManagerComboUsage;
  /** Present only when the backend emits validation warnings. */
  warnings?: string[];
}

/** Create body: mirrors the create handler bind struct. */
export interface CreateComboInput {
  /** Model id clients request; empty lets the backend derive a slug from name. A changed id on update renames the combo and its key ACL entries. */
  id?: string;
  name: string;
  strategy: string;
  enabled?: boolean;
  members: ComboMember[];
  options: ComboOptions;
}

/** Update body: all fields optional (PUT handler bind struct). */
export interface UpdateComboInput {
  id?: string;
  name?: string;
  strategy?: string;
  enabled?: boolean;
  members?: ComboMember[];
  options?: ComboOptions;
}

/** Mirrors the DryRunCombo response. */
export interface ComboDryRunResult {
  model: string;
  credential: string;
  combo_name: string;
}

const PATH = '/api-manager/combos';

export const apiManagerCombosApi = {
  async list(): Promise<ApiManagerCombo[]> {
    const data = await apiClient.get<{ combos?: ApiManagerCombo[] }>(PATH);
    return data.combos ?? [];
  },

  get: (id: string) => apiClient.get<ApiManagerCombo>(`${PATH}/${id}`),

  create: (input: CreateComboInput) => apiClient.post<ApiManagerCombo>(PATH, input),

  update: (id: string, input: UpdateComboInput) =>
    apiClient.put<ApiManagerCombo>(`${PATH}/${id}`, input),

  delete: (id: string) => apiClient.delete<{ ok: boolean }>(`${PATH}/${id}`),

  dryRun: (id: string) => apiClient.post<ComboDryRunResult>(`${PATH}/${id}/dry-run`),
};
