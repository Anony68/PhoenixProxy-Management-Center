import { describe, expect, test } from 'bun:test';
import { buildComboEntrypointUrl, checkComboEntrypoint } from '../src/features/routing/entrypoint';

describe('buildComboEntrypointUrl', () => {
  test('normalizes trailing slashes and management suffixes', () => {
    expect(buildComboEntrypointUrl('http://127.0.0.1:8317/')).toBe('http://127.0.0.1:8317/v1');
    expect(buildComboEntrypointUrl('https://proxy.example.com/v8/management')).toBe(
      'https://proxy.example.com/v1'
    );
  });

  test('adds the protocol when the host omits it', () => {
    expect(buildComboEntrypointUrl('proxy.example.com')).toBe('http://proxy.example.com/v1');
  });
});

describe('checkComboEntrypoint', () => {
  test('requests the models endpoint and returns its HTTP status', async () => {
    let requestedUrl = '';
    const status = await checkComboEntrypoint('http://proxy.example.com/v1', async (input) => {
      requestedUrl = String(input);
      return { status: 401 } as Response;
    });

    expect(requestedUrl).toBe('http://proxy.example.com/v1/models');
    expect(status).toBe(401);
  });

  test('returns null for a network failure', async () => {
    const status = await checkComboEntrypoint('http://proxy.example.com/v1', async () => {
      throw new Error('offline');
    });
    expect(status).toBeNull();
  });
});
