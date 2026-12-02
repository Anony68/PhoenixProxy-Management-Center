import { describe, expect, test } from 'bun:test';
import {
  COMBO_ACCOUNT_AUTO,
  comboAccountOptionsForMember,
  comboAccountsForProviderType,
  comboMemberFromStep,
  comboModelOptionsForMember,
  comboModelsForProviderType,
  comboProviderOptions,
  comboProviderTypeOptions,
} from '../src/features/routing/comboBuilder';
import { buildRoutingBoard } from '../src/services/api/routing';
import type { AuthFileItem } from '../src/types/authFile';
import type { RoutingMember, RoutingModelCatalog } from '../src/types/routing';

const RAW = {
  routing: {
    strategy: 'weighted-round-robin',
    'force-model-prefix': false,
  },
  'api-keys': {
    codex: [
      {
        name: 'opencode',
        'base-url': 'https://opencode.example/v1',
        prefix: 'oc',
        keys: [{ 'api-key': 'sk-codex-aaaa' }],
      },
    ],
    claude: [
      {
        name: 'claude-disabled',
        'excluded-models': ['*'],
        keys: [{ 'api-key': 'sk-claude-cccc' }],
      },
    ],
  },
};

const FILES: AuthFileItem[] = [
  { name: 'main.json', type: 'codex', email: 'main@example.com', priority: 0 },
  { name: 'alt.json', provider: 'Codex', email: 'alt@example.com', priority: 1 },
  { name: 'claude.json', type: 'claude', priority: 0 },
  { name: 'disabled.json', type: 'gemini', disabled: true, priority: 0 },
  { name: 'empty-type.json', type: '', priority: 0 },
];

const catalog: RoutingModelCatalog = {
  channels: { codex: ['gpt-5', 'gpt-5-mini'], claude: ['claude-sonnet'] },
  credentials: {
    'main.json': ['gpt-5'],
    'alt.json': ['gpt-5-codex'],
    'claude.json': ['claude-opus'],
  },
};

const board = () => buildRoutingBoard(RAW, FILES);

describe('comboBuilder', () => {
  test('provider type options: unique enabled auth-file types, sorted', () => {
    expect(comboProviderTypeOptions(FILES)).toEqual([
      { value: 'claude', label: 'claude' },
      { value: 'codex', label: 'codex' },
    ]);
  });

  test('provider type options include apiKey-only families from board', () => {
    const rawWithGemini = {
      ...RAW,
      'api-keys': {
        ...RAW['api-keys'],
        gemini: [
          {
            name: 'g-key',
            keys: [{ 'api-key': 'sk-gemini-zzzz' }],
          },
        ],
      },
    };
    // gemini auth file is disabled; type must still appear via apiKey board member
    const options = comboProviderTypeOptions(FILES, buildRoutingBoard(rawWithGemini, FILES));
    expect(options.map((option) => option.value)).toEqual(['claude', 'codex', 'gemini']);
  });

  test('accounts for provider type: Auto first, then matching enabled files', () => {
    expect(comboAccountsForProviderType(FILES, 'codex')).toEqual([
      { value: COMBO_ACCOUNT_AUTO, label: 'Auto' },
      { value: 'main.json', label: 'main@example.com' },
      { value: 'alt.json', label: 'alt@example.com' },
    ]);

    expect(comboAccountsForProviderType(FILES, 'gemini')).toEqual([
      { value: COMBO_ACCOUNT_AUTO, label: 'Auto' },
    ]);

    expect(comboAccountsForProviderType(FILES, 'claude')[1]).toEqual({
      value: 'claude.json',
      label: 'claude.json',
    });
  });

  test('models for provider type union credential + apiKey families', () => {
    const models = comboModelsForProviderType(FILES, 'codex', board(), catalog, false);
    expect(models).toContain('gpt-5');
    expect(models).toContain('gpt-5-mini');
    expect(models).toContain('oc/gpt-5');
    expect(models).toContain('gpt-5-codex');
    expect(models).not.toContain('claude-opus');

    const forced = comboModelsForProviderType(FILES, 'codex', board(), catalog, true);
    expect(forced).toContain('oc/gpt-5');
    expect(forced).toContain('oc/gpt-5-mini');
    expect(forced).not.toContain('gpt-5-mini');

    expect(comboModelsForProviderType(FILES, 'codex', null, catalog, false).length).toBeGreaterThan(
      0
    );
  });

  test('legacy provider options skip disabled members', () => {
    const options = comboProviderOptions(board());
    const values = options.map((option) => option.value);
    expect(values).toContain('key:codex:0:0');
    expect(values).toContain('cred:main.json');
    expect(values).not.toContain('key:claude:0:0');
    for (const option of options) {
      expect(option.memberKey).toBe(option.value);
      expect(option.label.length).toBeGreaterThan(0);
    }
  });

  test('model options include prefix forms like collectModelOptions', () => {
    const member = board().members.find((entry) => entry.key === 'key:codex:0:0');
    expect(member).toBeTruthy();
    const both = comboModelOptionsForMember(member!, catalog, false);
    expect(both).toContain('gpt-5');
    expect(both).toContain('oc/gpt-5');
    expect(both).toContain('gpt-5-mini');
    expect(both).toContain('oc/gpt-5-mini');

    const forced = comboModelOptionsForMember(member!, catalog, true);
    expect(forced).toEqual(['oc/gpt-5', 'oc/gpt-5-mini']);

    const unknown: RoutingMember = {
      ...member!,
      modelSource: { type: 'channel', channel: 'missing' },
    };
    expect(comboModelOptionsForMember(unknown, catalog, false)).toEqual([]);
  });

  test('account options: Auto only for apiKey; Auto+auth name for credential', () => {
    const members = board().members;
    const apiKey = members.find((entry) => entry.key === 'key:codex:0:0')!;
    const credential = members.find((entry) => entry.key === 'cred:main.json')!;

    expect(comboAccountOptionsForMember(apiKey)).toEqual([
      { value: COMBO_ACCOUNT_AUTO, label: 'Auto' },
    ]);
    expect(comboAccountOptionsForMember(credential)).toEqual([
      { value: COMBO_ACCOUNT_AUTO, label: 'Auto' },
      { value: 'main.json', label: credential.name },
    ]);
  });

  test('comboMemberFromStep maps Auto to empty credential', () => {
    expect(
      comboMemberFromStep({
        model: 'gpt-5',
        credential: COMBO_ACCOUNT_AUTO,
      })
    ).toEqual({
      model: 'gpt-5',
      weight: 1,
      credential: '',
      priority: 0,
    });

    expect(
      comboMemberFromStep({
        model: 'gpt-5',
        credential: 'main.json',
        weight: 3,
        priority: 2,
      })
    ).toEqual({
      model: 'gpt-5',
      weight: 3,
      credential: 'main.json',
      priority: 2,
    });
  });
});
