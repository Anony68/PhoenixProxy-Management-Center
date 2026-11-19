import { describe, expect, test } from 'bun:test';
import { isAuthFileUnauthorized } from '../src/features/authFiles/constants';
import { oauthCardIdForAuthType } from '../src/features/oauth/providers';
import type { AuthFileItem } from '../src/types';

const file = (status_message: string) => ({ name: 'a.json', status_message }) as AuthFileItem;

describe('re-auth detection', () => {
  test('flags unauthorized status messages', () => {
    expect(isAuthFileUnauthorized(file('unauthorized'))).toBe(true);
    expect(
      isAuthFileUnauthorized(
        file(
          '{"type":"error","error":{"type":"authentication_error","message":"OAuth token has expired"}}'
        )
      )
    ).toBe(true);
    expect(isAuthFileUnauthorized(file('invalid_grant'))).toBe(true);
    expect(isAuthFileUnauthorized(file('exceeded_current_quota_error'))).toBe(false);
    expect(isAuthFileUnauthorized(file(''))).toBe(false);
  });

  test('maps auth file types to OAuth cards', () => {
    expect(oauthCardIdForAuthType('claude')).toBe('anthropic');
    expect(oauthCardIdForAuthType('kimi-ai')).toBe('kimi-ai');
    expect(oauthCardIdForAuthType('gemini')).toBeUndefined();
  });
});
