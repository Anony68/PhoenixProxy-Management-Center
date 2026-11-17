import { apiClient } from './client';

/** Mirrors usage.QuotaSnapshot in internal/usage/quota_history.go. */
export interface QuotaSnapshot {
  ts_ms?: number;
  auth_name: string;
  provider: string;
  label: string;
  remaining: number;
}

export const quotaHistoryApi = {
  record: (snapshots: QuotaSnapshot[]) =>
    apiClient.post<{ written: number }>('/observability/quota/history', { snapshots }),
  list: (params: { from?: string; auth_names?: string }) =>
    apiClient
      .get<{ snapshots: QuotaSnapshot[] }>('/observability/quota/history', { params })
      .then((res) => res.snapshots ?? []),
};

export interface QuotaLatest {
  credentials: {
    name: string;
    provider: string;
    fetched_at_ms: number;
    /** Subscription plan reported by the provider (Plus, Pro, Max 20x, Ultra, ...). */
    plan?: string;
    /** remaining_count: uses left for limits without a known total (ChatGPT Web). */
    windows: { label: string; remaining: number; reset_at_ms?: number; remaining_count?: number }[];
    error?: string;
  }[];
  providers: string[];
  interval_seconds: number;
}

export const quotaLatestApi = {
  get: () => apiClient.get<QuotaLatest>('/observability/quota/latest'),
  /** Polls one credential when `name` is given, otherwise a full round. */
  refresh: (name?: string) =>
    apiClient.post<QuotaLatest>('/observability/quota/latest', undefined, {
      params: name ? { name } : undefined,
    }),
};
