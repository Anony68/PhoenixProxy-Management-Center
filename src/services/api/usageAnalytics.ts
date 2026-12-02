import { apiClient } from './client';

/** Mirrors usage.GroupStats in internal/usage/events.go. */
export interface UsageStats {
  requests: number;
  success: number;
  tokens_in: number;
  tokens_out: number;
  tokens_reasoning: number;
  tokens_cached: number;
  cost_usd: number;
  avg_latency_ms: number;
  last_ms: number;
}

/** One aggregated row; only the grouping fields of its section are set. */
export interface UsageAnalyticsRow extends UsageStats {
  date?: string;
  /** Viewer-local hour of day (0-23), set only in hourly sections. */
  hour?: number;
  model?: string;
  provider?: string;
  auth_id?: string;
  api_key_id?: string;
  service_tier?: string;
}

export interface UsageAnalyticsSummary extends UsageStats {
  unique_models: number;
  unique_providers: number;
  unique_accounts: number;
  unique_api_keys: number;
  client_requests: number;
  retried_requests: number;
}

/** Mirrors the GetUsageAnalytics response in internal/api/handlers/management/usage_analytics.go. */
export interface UsageAnalytics {
  from: string;
  to: string;
  retention: number;
  summary: UsageAnalyticsSummary;
  daily: UsageAnalyticsRow[];
  by_model: UsageAnalyticsRow[];
  by_provider: UsageAnalyticsRow[];
  by_account: UsageAnalyticsRow[];
  by_api_key: UsageAnalyticsRow[];
  by_service_tier: UsageAnalyticsRow[];
  daily_by_model: UsageAnalyticsRow[];
  daily_by_provider: UsageAnalyticsRow[];
  /** api_key_id × hour; missing on servers older than this field. */
  hourly_by_api_key?: UsageAnalyticsRow[];
}

export interface UsageAnalyticsQuery {
  from: string;
  to: string;
  api_key_ids?: string;
  tz_offset?: number;
}

export const usageAnalyticsApi = {
  get: (query: UsageAnalyticsQuery) =>
    apiClient.get<UsageAnalytics>('/observability/usage/analytics', { params: query }),
};

/** Mirrors usage.EventRow in internal/usage/events.go. */
export interface UsageEvent {
  id: number;
  ts_ms: number;
  request_id: string;
  trace_id: string;
  api_key_id: string;
  provider: string;
  model: string;
  alias: string;
  auth_id: string;
  service_tier: string;
  ok: boolean;
  status_code: number;
  stream: boolean;
  tokens_in: number;
  tokens_out: number;
  tokens_reasoning: number;
  tokens_cached: number;
  cost_usd: number;
  latency_ms: number;
  ttft_ms: number;
}

export interface UsageEventsQuery extends Partial<UsageAnalyticsQuery> {
  model?: string;
  provider?: string;
  auth_id?: string;
  trace_id?: string;
  status?: '' | 'ok' | 'error';
  before_id?: number;
  limit?: number;
  facets?: 1;
}

export interface UsageEventsPage {
  events: UsageEvent[];
  models?: string[];
  providers?: string[];
  accounts?: string[];
}

export const usageEventsApi = {
  list: (query: UsageEventsQuery) =>
    apiClient.get<UsageEventsPage>('/observability/usage/events', { params: query }),
  clear: () => apiClient.delete<{ ok: boolean }>('/observability/usage/events'),
};

/** Mirrors headroomStats in internal/api/handlers/management/headroom_stats.go. */
export interface HeadroomStats {
  date?: string;
  model?: string;
  requests: number;
  compressed_requests: number;
  tokens_before: number;
  tokens_after: number;
  tokens_saved: number;
  cache_read_tokens: number;
  cache_write_tokens: number;
  savings_pct: number;
  avg_optimize_ms: number;
}

/** Aggregated Headroom proxy request log; enabled is false when claude-code-router.headroom-log is unset. */
export interface HeadroomStatsResponse {
  enabled: boolean;
  from: string;
  to: string;
  passthrough_requests: number;
  summary: HeadroomStats;
  daily: HeadroomStats[];
  by_model: HeadroomStats[];
  transforms: Record<string, number>;
}

export const headroomStatsApi = {
  get: (query: Omit<UsageAnalyticsQuery, 'api_key_ids'>) =>
    apiClient.get<HeadroomStatsResponse>('/observability/headroom/stats', { params: query }),
};
