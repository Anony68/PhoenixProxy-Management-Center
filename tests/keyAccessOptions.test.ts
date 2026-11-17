import { describe, expect, test } from 'bun:test';
import {
  KEY_ENDPOINT_OPTIONS,
  KEY_SCOPE_OPTIONS,
  countApiManagerKeysByStatus,
  emptyAccessSchedule,
  filterApiManagerKeys,
  fromLocalDateTimeInputValue,
  knownScopeValues,
  mergeScopeToggle,
  mergeEndpointToggle,
  toLocalDateTimeInputValue,
  unknownScopeValues,
} from '../src/features/apiManager/keyAccessOptions';
import type { ApiManagerKey } from '../src/services/api';

const baseKey = (overrides: Partial<ApiManagerKey>): ApiManagerKey =>
  ({
    id: '1',
    name: 'k',
    key_prefix: 'phx_',
    masked: 'phx_••••',
    model_access_mode: 'all',
    allowed_models: [],
    blocked_models: [],
    allowed_combos: [],
    catalog_scope: 'all',
    allowed_endpoints: [],
    scopes: [],
    max_requests_per_minute: null,
    max_requests_per_day: null,
    daily_usage_limit_usd: null,
    weekly_usage_limit_usd: null,
    usage_limit_enabled: false,
    max_devices: null,
    ip_allowlist: [],
    access_schedule: emptyAccessSchedule(),
    expires_at: null,
    is_active: true,
    revoked_at: null,
    is_banned: false,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...overrides,
  }) as ApiManagerKey;

describe('keyAccessOptions', () => {
  test('known scopes are fixed OmniRoute-compatible tags', () => {
    expect(KEY_SCOPE_OPTIONS.map((o) => o.value)).toEqual([
      'manage',
      'self:usage',
      'self:account-quota',
    ]);
    expect(knownScopeValues()).toEqual(new Set(['manage', 'self:usage', 'self:account-quota']));
  });

  test('mergeScopeToggle keeps unknown free-text scopes', () => {
    const current = ['manage', 'custom:foo'];
    expect(mergeScopeToggle(current, 'self:usage', true)).toEqual([
      'manage',
      'custom:foo',
      'self:usage',
    ]);
    expect(mergeScopeToggle(current, 'manage', false)).toEqual(['custom:foo']);
    expect(unknownScopeValues(['manage', 'legacy', 'self:usage'])).toEqual(['legacy']);
  });

  test('endpoint options cover Phoenix /v1 prefixes', () => {
    const values = KEY_ENDPOINT_OPTIONS.map((o) => o.value);
    expect(values).toContain('/v1/models');
    expect(values).toContain('/v1/chat/completions');
    expect(values).toContain('/v1/messages');
    expect(values).toContain('/v1/responses');
  });

  test('mergeEndpointToggle adds and removes without dupes', () => {
    expect(mergeEndpointToggle([], '/v1/models', true)).toEqual(['/v1/models']);
    expect(mergeEndpointToggle(['/v1/models'], '/v1/models', true)).toEqual(['/v1/models']);
    expect(mergeEndpointToggle(['/v1/models', '/v1/messages'], '/v1/models', false)).toEqual([
      '/v1/messages',
    ]);
  });

  test('filterApiManagerKeys by status', () => {
    const keys = [
      baseKey({ id: 'a', is_active: true }),
      baseKey({ id: 'b', is_active: false }),
      baseKey({ id: 'c', is_banned: true }),
      baseKey({ id: 'd', revoked_at: '2026-02-01T00:00:00Z', is_active: false }),
    ];
    expect(filterApiManagerKeys(keys, 'all').map((k) => k.id)).toEqual(['a', 'b', 'c', 'd']);
    expect(filterApiManagerKeys(keys, 'active').map((k) => k.id)).toEqual(['a']);
    expect(filterApiManagerKeys(keys, 'inactive').map((k) => k.id)).toEqual(['b', 'c']);
    expect(filterApiManagerKeys(keys, 'revoked').map((k) => k.id)).toEqual(['d']);
    expect(countApiManagerKeysByStatus(keys)).toEqual({
      all: 4,
      active: 1,
      inactive: 2,
      revoked: 1,
    });
  });

  test('filterApiManagerKeys combines status and case-insensitive search', () => {
    const keys = [
      baseKey({ id: 'a', name: 'Production Client', masked: 'phx_ABC••••' }),
      baseKey({ id: 'b', name: 'Staging Client', masked: 'phx_DEF••••', is_active: false }),
      baseKey({ id: 'c', name: 'Production Backup', masked: 'phx_GHI••••' }),
    ];

    expect(filterApiManagerKeys(keys, 'all', '  production ').map((key) => key.id)).toEqual([
      'a',
      'c',
    ]);
    expect(filterApiManagerKeys(keys, 'all', 'phx_def').map((key) => key.id)).toEqual(['b']);
    expect(filterApiManagerKeys(keys, 'inactive', 'production')).toEqual([]);
    expect(filterApiManagerKeys(keys, 'active', 'missing')).toEqual([]);
  });

  test('datetime local round-trip helpers', () => {
    expect(toLocalDateTimeInputValue(null)).toBe('');
    expect(toLocalDateTimeInputValue('')).toBe('');
    const local = toLocalDateTimeInputValue('2026-06-15T12:30:00.000Z');
    expect(local).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
    const back = fromLocalDateTimeInputValue(local);
    expect(back).toBeTruthy();
    expect(fromLocalDateTimeInputValue('')).toBeNull();
  });
});
