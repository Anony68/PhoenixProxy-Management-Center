/**
 * API Manager keys client.
 *
 * Mirrors the backend JSON of internal/api/handlers/management/api_manager_keys.go
 * (apiManagerKeyResponse) and api_manager_usage.go (GetAPIManagerKeyUsage).
 * Uses RELATIVE paths; apiClient prepends the /v8/management prefix.
 */

import { apiClient } from './client';

/** Mirrors internal/apimanager/types.go AccessSchedule. */
export interface AccessSchedule {
  enabled: boolean;
  from: string;
  until: string;
  days: number[];
  tz: string;
}

/** Mirrors apiManagerKeyResponse in api_manager_keys.go. */
export interface ApiManagerKey {
  id: string;
  name: string;
  key_prefix: string;
  masked: string;
  model_access_mode: string;
  allowed_models: string[];
  blocked_models: string[];
  allowed_combos: string[];
  catalog_scope: string;
  allowed_endpoints: string[];
  scopes: string[];
  max_requests_per_minute: number | null;
  max_requests_per_day: number | null;
  daily_usage_limit_usd: number | null;
  weekly_usage_limit_usd: number | null;
  usage_limit_enabled: boolean;
  /** Daily token limit per combo id; combos not listed are unlimited. */
  combo_daily_token_limits: Record<string, number>;
  /** Only on list responses; absent when usage cannot be loaded. */
  combo_tokens_today?: Record<string, number>;
  combo_boosts?: Record<string, { percent: number; expires_at: string }>;
  max_devices: number | null;
  ip_allowlist: string[];
  access_schedule: AccessSchedule;
  expires_at: string | null;
  is_active: boolean;
  revoked_at: string | null;
  is_banned: boolean;
  created_at: string;
  updated_at: string;
  /** Plaintext secret, returned ONLY on create and regenerate. */
  secret?: string;
}

/** Create body: mirrors the create handler bind struct. */
export interface CreateApiManagerKeyInput {
  name: string;
  model_access_mode: string;
  allowed_models: string[];
  blocked_models: string[];
  allowed_combos: string[];
  catalog_scope: string;
  allowed_endpoints: string[];
  scopes: string[];
  usage_limit_enabled: boolean;
  ip_allowlist: string[];
  access_schedule: AccessSchedule;
  max_requests_per_minute?: number | null;
  max_requests_per_day?: number | null;
  daily_usage_limit_usd?: number | null;
  weekly_usage_limit_usd?: number | null;
  combo_daily_token_limits?: Record<string, number> | null;
  max_devices?: number | null;
  /** RFC3339 string. */
  expires_at?: string | null;
}

/** Patch body: all fields optional, plus is_active / is_banned toggles. */
export type UpdateApiManagerKeyInput = Partial<CreateApiManagerKeyInput> & {
  is_active?: boolean;
  is_banned?: boolean;
};

/** Mirrors usage.BucketStats in internal/usage/recorder.go. */
export interface ApiManagerKeyUsageBucket {
  requests_ok: number;
  requests_err: number;
  tokens_in: number;
  tokens_out: number;
  cost_usd: number;
  window_start: string;
  bucket: string;
}

/** Mirrors the GetAPIManagerKeyUsage response envelope. */
export interface ApiManagerKeyUsage {
  key_id: string;
  bucket: string;
  from: string;
  to: string;
  buckets: ApiManagerKeyUsageBucket[];
  device_count: number;
}

/** Optional query params for the usage endpoint. */
export interface ApiManagerKeyUsageQuery {
  bucket?: string;
  from?: string;
  to?: string;
}

const PATH = '/api-manager/keys';

export const apiManagerKeysApi = {
  async list(): Promise<ApiManagerKey[]> {
    const data = await apiClient.get<{ keys?: ApiManagerKey[] }>(PATH);
    return data.keys ?? [];
  },

  get: (id: string) => apiClient.get<ApiManagerKey>(`${PATH}/${id}`),

  create: (input: CreateApiManagerKeyInput) => apiClient.post<ApiManagerKey>(PATH, input),

  update: (id: string, input: UpdateApiManagerKeyInput) =>
    apiClient.patch<ApiManagerKey>(`${PATH}/${id}`, input),

  setComboBoost: (id: string, combo: string, percent: number) =>
    apiClient.put(`${PATH}/${id}/combo-boosts/${encodeURIComponent(combo)}`, { percent }),

  revoke: (id: string) => apiClient.post<{ ok: boolean }>(`${PATH}/${id}/revoke`),

  regenerate: (id: string) => apiClient.post<ApiManagerKey>(`${PATH}/${id}/regenerate`),

  /** Full key for copying again; 404 `secret_unavailable` for keys created before secrets were stored. */
  secret: (id: string) => apiClient.get<{ secret: string }>(`${PATH}/${id}/secret`),

  usage: (id: string, query?: ApiManagerKeyUsageQuery) =>
    apiClient.get<ApiManagerKeyUsage>(`${PATH}/${id}/usage`, { params: query }),
};
