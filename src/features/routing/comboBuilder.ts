import { normalizeProviderKey } from '@/features/authFiles/constants';
import type { ComboMember } from '@/services/api';
import type { RoutingBoard, RoutingMember, RoutingModelCatalog } from '@/types/routing';
import { memberModels } from './logic';

export const COMBO_ACCOUNT_AUTO = '';

export type AuthFileLike = {
  name: string;
  type?: string | null;
  provider?: string | null;
  disabled?: boolean;
  email?: string | null;
};

export type ComboProviderOption = { value: string; label: string; memberKey: string };
export type ComboAccountOption = { value: string; label: string };

const fileProviderType = (file: AuthFileLike): string =>
  normalizeProviderKey(String(file.type ?? file.provider ?? ''));

const isEnabledFile = (file: AuthFileLike): boolean => file.disabled !== true;

/** Unique non-empty provider keys from enabled auth files and board members, sorted. */
export function comboProviderTypeOptions(
  files: readonly AuthFileLike[],
  board?: RoutingBoard | null
): { value: string; label: string }[] {
  const keys = new Set<string>();
  for (const file of files) {
    if (!isEnabledFile(file)) continue;
    const key = fileProviderType(file);
    if (!key) continue;
    keys.add(key);
  }
  if (board) {
    for (const member of board.members) {
      if (member.disabled) continue;
      if (member.kind !== 'credential' && member.kind !== 'apiKey') continue;
      const key = normalizeProviderKey(member.family);
      if (!key || key === 'unknown') continue;
      keys.add(key);
    }
  }
  return [...keys]
    .sort((left, right) => left.localeCompare(right))
    .map((value) => ({ value, label: value }));
}

/** Auto first, then every enabled auth file of that provider type. */
export function comboAccountsForProviderType(
  files: readonly AuthFileLike[],
  providerType: string
): ComboAccountOption[] {
  const wanted = normalizeProviderKey(providerType);
  const options: ComboAccountOption[] = [{ value: COMBO_ACCOUNT_AUTO, label: 'Auto' }];
  if (!wanted) return options;

  for (const file of files) {
    if (!isEnabledFile(file)) continue;
    if (fileProviderType(file) !== wanted) continue;
    const label = (file.email ?? '').trim() || file.name;
    options.push({ value: file.name, label });
  }
  return options;
}

/**
 * Models for a provider type: union of callable models from board members whose
 * credential/apiKey family matches the type (via comboModelOptionsForMember).
 * Falls back to credential catalog entries for matching auth files when board is absent.
 */
export function comboModelsForProviderType(
  files: readonly AuthFileLike[],
  providerType: string,
  board: RoutingBoard | null | undefined,
  catalog: RoutingModelCatalog,
  forceModelPrefix: boolean
): string[] {
  const wanted = normalizeProviderKey(providerType);
  if (!wanted) return [];

  const options = new Map<string, string>();
  const add = (id: string) => {
    if (!id) return;
    if (!options.has(id.toLowerCase())) options.set(id.toLowerCase(), id);
  };

  if (board) {
    for (const member of board.members) {
      if (member.disabled) continue;
      if (member.kind !== 'credential' && member.kind !== 'apiKey') continue;
      if (normalizeProviderKey(member.family) !== wanted) continue;
      for (const model of comboModelOptionsForMember(member, catalog, forceModelPrefix)) {
        add(model);
      }
    }
  } else {
    for (const file of files) {
      if (!isEnabledFile(file)) continue;
      if (fileProviderType(file) !== wanted) continue;
      const models = catalog.credentials[file.name];
      if (!models) continue;
      for (const model of models) add(model);
    }
    const channelModels = catalog.channels[wanted];
    if (channelModels) {
      for (const model of channelModels) add(model);
    }
  }

  return [...options.values()].sort((left, right) => left.localeCompare(right));
}

/** Non-disabled members as provider options. value = member.key */
export function comboProviderOptions(board: RoutingBoard): ComboProviderOption[] {
  return board.members
    .filter((member) => !member.disabled)
    .map((member) => ({
      value: member.key,
      memberKey: member.key,
      label: member.detail ? `${member.name} · ${member.detail}` : member.name,
    }));
}

/** Callable model ids for a member (same rules as collectModelOptions for one member). null models → []. */
export function comboModelOptionsForMember(
  member: RoutingMember,
  catalog: RoutingModelCatalog,
  forceModelPrefix: boolean
): string[] {
  const models = memberModels(member, catalog);
  if (!models) return [];

  const options = new Map<string, string>();
  const add = (id: string) => {
    if (!options.has(id.toLowerCase())) options.set(id.toLowerCase(), id);
  };

  for (const model of models) {
    if (member.modelSource.type === 'credential') {
      add(model);
      continue;
    }
    if (!member.prefix || !forceModelPrefix) add(model);
    if (member.prefix) add(`${member.prefix}/${model}`);
  }

  return [...options.values()].sort((left, right) => left.localeCompare(right));
}

/**
 * Account pin options for a member.
 * Always include Auto with value ''.
 * For kind==='credential': add { value: location.name, label: member.name }.
 */
export function comboAccountOptionsForMember(member: RoutingMember): ComboAccountOption[] {
  const options: ComboAccountOption[] = [{ value: COMBO_ACCOUNT_AUTO, label: 'Auto' }];
  if (member.location.kind === 'credential') {
    options.push({ value: member.location.name, label: member.name });
  }
  return options;
}

/** Build ComboMember from step picks. credential empty when Auto. default weight 1, priority 0. */
export function comboMemberFromStep(input: {
  model: string;
  credential?: string;
  weight?: number;
  priority?: number;
}): ComboMember {
  const credential = input.credential?.trim() ?? COMBO_ACCOUNT_AUTO;
  return {
    model: input.model.trim(),
    weight: input.weight ?? 1,
    credential: credential === COMBO_ACCOUNT_AUTO ? '' : credential,
    priority: input.priority ?? 0,
  };
}

/** Submit is allowed only when at least one member has a model. */
export function comboCanSubmit(members: readonly Pick<ComboMember, 'model'>[]): boolean {
  return members.some((member) => member.model.trim().length > 0);
}

/** i18n key for a combo strategy id (`priority` → `api_manager.combos.strategy_priority`). */
export function comboStrategyLabelKey(strategy: string): string {
  return `api_manager.combos.strategy_${strategy.replace(/-/g, '_')}`;
}
