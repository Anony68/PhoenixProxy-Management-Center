import type { AccessSchedule, ApiManagerKey } from '@/services/api';

export type KeyListStatusFilter = 'all' | 'active' | 'inactive' | 'revoked';

export type KeyOption = { value: string; labelKey: string };

/** OmniRoute-compatible capability tags persisted in scopes[]. */
export const KEY_SCOPE_OPTIONS: readonly KeyOption[] = [
  { value: 'manage', labelKey: 'api_manager.keys.scope_manage' },
  { value: 'self:usage', labelKey: 'api_manager.keys.scope_self_usage' },
  { value: 'self:account-quota', labelKey: 'api_manager.keys.scope_self_account_quota' },
] as const;

/** Phoenix /v1 prefixes enforced by AllowEndpoint (empty list = all). */
export const KEY_ENDPOINT_OPTIONS: readonly KeyOption[] = [
  { value: '/v1/models', labelKey: 'api_manager.keys.endpoint_models' },
  { value: '/v1/chat/completions', labelKey: 'api_manager.keys.endpoint_chat' },
  { value: '/v1/messages', labelKey: 'api_manager.keys.endpoint_messages' },
  { value: '/v1/responses', labelKey: 'api_manager.keys.endpoint_responses' },
  { value: '/v1/images', labelKey: 'api_manager.keys.endpoint_images' },
  { value: '/v1/videos', labelKey: 'api_manager.keys.endpoint_videos' },
  { value: '/v1/realtime', labelKey: 'api_manager.keys.endpoint_realtime' },
  { value: '/v1/ws', labelKey: 'api_manager.keys.endpoint_ws' },
] as const;

export const SCHEDULE_DAY_OPTIONS: readonly { value: number; labelKey: string }[] = [
  { value: 0, labelKey: 'api_manager.keys.day_sun' },
  { value: 1, labelKey: 'api_manager.keys.day_mon' },
  { value: 2, labelKey: 'api_manager.keys.day_tue' },
  { value: 3, labelKey: 'api_manager.keys.day_wed' },
  { value: 4, labelKey: 'api_manager.keys.day_thu' },
  { value: 5, labelKey: 'api_manager.keys.day_fri' },
  { value: 6, labelKey: 'api_manager.keys.day_sat' },
] as const;

export function knownScopeValues(): Set<string> {
  return new Set(KEY_SCOPE_OPTIONS.map((option) => option.value));
}

export function knownEndpointValues(): Set<string> {
  return new Set(KEY_ENDPOINT_OPTIONS.map((option) => option.value));
}

export function unknownScopeValues(scopes: readonly string[]): string[] {
  const known = knownScopeValues();
  return scopes.filter((scope) => scope && !known.has(scope));
}

export function unknownEndpointValues(endpoints: readonly string[]): string[] {
  const known = knownEndpointValues();
  return endpoints.filter((endpoint) => endpoint && !known.has(endpoint));
}

function toggleListValue(values: readonly string[], value: string, enabled: boolean): string[] {
  const next = values.filter((item) => item && item !== value);
  if (enabled) next.push(value);
  return next;
}

export function mergeScopeToggle(
  scopes: readonly string[],
  scope: string,
  enabled: boolean
): string[] {
  return toggleListValue(scopes, scope, enabled);
}

export function mergeEndpointToggle(
  endpoints: readonly string[],
  endpoint: string,
  enabled: boolean
): string[] {
  return toggleListValue(endpoints, endpoint, enabled);
}

export function emptyAccessSchedule(): AccessSchedule {
  return { enabled: false, from: '', until: '', days: [], tz: '' };
}

export function filterApiManagerKeys(
  keys: readonly ApiManagerKey[],
  status: KeyListStatusFilter,
  query = ''
): ApiManagerKey[] {
  const normalizedQuery = query.trim().toLocaleLowerCase();
  return keys.filter((key) => {
    const revoked = Boolean(key.revoked_at);
    const matchesStatus =
      status === 'all' ||
      (status === 'revoked' && revoked) ||
      // A banned key (legacy flag) is just an inactive key: one on/off switch controls access.
      (status === 'active' && key.is_active && !key.is_banned && !revoked) ||
      (status === 'inactive' && (!key.is_active || key.is_banned) && !revoked);
    if (!matchesStatus) return false;
    if (!normalizedQuery) return true;
    return [key.name, key.masked].some((value) =>
      value.toLocaleLowerCase().includes(normalizedQuery)
    );
  });
}

export function countApiManagerKeysByStatus(
  keys: readonly ApiManagerKey[]
): Record<KeyListStatusFilter, number> {
  return {
    all: keys.length,
    active: filterApiManagerKeys(keys, 'active').length,
    inactive: filterApiManagerKeys(keys, 'inactive').length,
    revoked: filterApiManagerKeys(keys, 'revoked').length,
  };
}

export function toLocalDateTimeInputValue(value: string | null | undefined): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function fromLocalDateTimeInputValue(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const date = new Date(trimmed);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

export function toggleScheduleDay(
  days: readonly number[],
  day: number,
  enabled: boolean
): number[] {
  const next = days.filter((item) => item !== day);
  if (enabled) next.push(day);
  return next.sort((left, right) => left - right);
}
