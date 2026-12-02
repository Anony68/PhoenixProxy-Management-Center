import { describe, expect, test } from 'bun:test';
import { isQuickStartComplete, buildChecklist } from '../src/features/quickStart/checklist';

describe('quickStart checklist', () => {
  test('complete when all required flags true', () => {
    expect(
      isQuickStartComplete({
        hasManagementAccess: true,
        hasProviderCredential: true,
        hasClientApiKey: true,
      })
    ).toBe(true);
  });

  test('incomplete when any required flag false', () => {
    expect(
      isQuickStartComplete({
        hasManagementAccess: true,
        hasProviderCredential: false,
        hasClientApiKey: true,
      })
    ).toBe(false);
  });

  test('buildChecklist only returns incomplete items when includeDone=false', () => {
    const items = buildChecklist(
      {
        hasManagementAccess: true,
        hasProviderCredential: false,
        hasClientApiKey: true,
      },
      { includeDone: false }
    );
    expect(items.map((i) => i.id)).toEqual(['provider_credential']);
  });
});
