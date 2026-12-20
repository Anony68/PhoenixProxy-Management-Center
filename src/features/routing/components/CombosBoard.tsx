/**
 * Combos board: form-only section for the API Manager combo API.
 *
 * Renders inside the Routing page. Persists through apiManagerCombosApi.
 * When a routing board is available, members are built as Provider type → Model → Account steps.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { parseComboLimit } from '@/features/apiManager/comboLimits';
import { AutocompleteInput } from '@/components/ui/AutocompleteInput';
import { Button } from '@/components/ui/Button';
import { Collapsible } from '@/components/ui/Collapsible';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';
import { Sheet } from '@/components/ui/Sheet';
import sheetForm from '@/features/providers/sheets/forms/sharedForm.module.scss';
import { Select } from '@/components/ui/Select';
import { Skeleton } from '@/components/ui/Skeleton';
import { ToggleSwitch } from '@/components/ui/ToggleSwitch';
import {
  IconCheck,
  IconCopy,
  IconLoader2,
  IconPencil,
  IconPlus,
  IconSatellite,
  IconTrash2,
} from '@/components/ui/icons';
import { ProviderStatusBar } from '@/components/providers/ProviderStatusBar';
import { getAuthFileIcon, getTypeLabel } from '@/features/authFiles/constants';
import authFileCardStyles from '@/features/authFiles/components/AuthFileCard.module.scss';
import { statusBarDataFromRecentRequests } from '@/utils/recentRequests';
import {
  COMBO_STRATEGIES,
  slugifyComboName,
  apiManagerCombosApi,
  type ApiManagerCombo,
  type ComboMember,
  type ComboOptions,
  type CreateComboInput,
} from '@/services/api';
import { useAuthStore, useNotificationStore, useThemeStore } from '@/stores';
import type { AuthFileItem } from '@/types/authFile';
import type { ResolvedTheme } from '@/types';
import type { RoutingBoard, RoutingModelCatalog } from '@/types/routing';
import { getErrorMessage } from '@/utils/helpers';
import { copyToClipboard } from '@/utils/clipboard';
import {
  COMBO_ACCOUNT_AUTO,
  comboAccountsForProviderType,
  comboCanSubmit,
  comboMemberFromStep,
  comboModelsForProviderType,
  comboProviderTypeOptions,
  comboStrategyLabelKey,
} from '../comboBuilder';
import { summarizeComboUsage } from '../comboUsage';
import { buildComboEntrypointUrl, checkComboEntrypoint } from '../entrypoint';
import { FieldHelp } from './FieldHelp';
import styles from './CombosBoard.module.scss';

const DEFAULT_OPTIONS: ComboOptions = {
  sticky_round_robin_limit: 0,
  skip_cooldown: false,
  cost_basis: '',
  credential_strategy: '',
  stall_failover: false,
};

const CREDENTIAL_STRATEGIES = ['', 'round-robin', 'most-quota', 'fill-first', 'weighted'] as const;

interface FormState {
  id: string | null;
  slug: string;
  name: string;
  strategy: string;
  enabled: boolean;
  members: ComboMember[];
  options: ComboOptions;
  dailyTokenLimit: string;
}

const emptyForm = (): FormState => ({
  id: null,
  slug: '',
  name: '',
  strategy: COMBO_STRATEGIES[0],
  enabled: true,
  members: [],
  options: { ...DEFAULT_OPTIONS },
  dailyTokenLimit: '',
});

const formFromCombo = (combo: ApiManagerCombo): FormState => ({
  id: combo.id,
  slug: combo.id,
  name: combo.name,
  strategy: combo.strategy || COMBO_STRATEGIES[0],
  enabled: combo.enabled,
  members: (combo.members ?? []).map((m) => ({ ...m })),
  options: { ...DEFAULT_OPTIONS, ...combo.options },
  dailyTokenLimit: String(combo.options?.daily_token_limit || ''),
});

export interface CombosBoardProps {
  board?: RoutingBoard | null;
  catalog?: RoutingModelCatalog | null;
  authFiles?: AuthFileItem[];
  /** Keep optional flat fallbacks for CombosPage / legacy */
  modelOptions?: string[];
  credentialOptions?: string[];
  /** Reports the loaded combo list so the page header can show its counts. */
  onCombosLoaded?: (combos: ApiManagerCombo[]) => void;
}

export function CombosBoard({
  board = null,
  catalog = null,
  authFiles = [],
  modelOptions = [],
  credentialOptions = [],
  onCombosLoaded,
}: CombosBoardProps) {
  const { t, i18n } = useTranslation();
  const showNotification = useNotificationStore((state) => state.showNotification);
  const showConfirmation = useNotificationStore((state) => state.showConfirmation);
  const resolvedTheme: ResolvedTheme = useThemeStore((state) => state.resolvedTheme);
  const apiBase = useAuthStore((state) => state.apiBase);

  const [combos, setCombos] = useState<ApiManagerCombo[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState | null>(null);
  const [dryRunText, setDryRunText] = useState<string | null>(null);
  const [entrypointCopied, setEntrypointCopied] = useState(false);
  const [endpointChecking, setEndpointChecking] = useState(false);
  const [endpointStatus, setEndpointStatus] = useState<number | null>(null);
  const [endpointCheckFailed, setEndpointCheckFailed] = useState(false);
  const entrypointCopyTimerRef = useRef<number | null>(null);

  const [stepProviderType, setStepProviderType] = useState('');
  const [stepModel, setStepModel] = useState('');
  const [stepCredential, setStepCredential] = useState(COMBO_ACCOUNT_AUTO);

  const useSteppedBuilder = Boolean(board);
  const entrypointUrl = useMemo(() => buildComboEntrypointUrl(apiBase), [apiBase]);

  useEffect(
    () => () => {
      if (entrypointCopyTimerRef.current !== null) {
        window.clearTimeout(entrypointCopyTimerRef.current);
      }
    },
    []
  );

  const strategyOptions = useMemo(
    () =>
      COMBO_STRATEGIES.map((value) => ({
        value,
        label: t(comboStrategyLabelKey(value), { defaultValue: value }),
      })),
    [t]
  );

  const metricFormatter = useMemo(
    () => new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 0 }),
    [i18n.language]
  );

  const providerTypeOptions = useMemo(() => {
    const options = comboProviderTypeOptions(authFiles, board);
    return options.map((option) => ({
      value: option.value,
      label: getTypeLabel(t, option.value),
    }));
  }, [authFiles, board, t]);

  const stepModelOptions = useMemo(() => {
    if (!stepProviderType || !catalog) return [];
    return comboModelsForProviderType(
      authFiles,
      stepProviderType,
      board,
      catalog,
      board?.forceModelPrefix ?? false
    );
  }, [authFiles, stepProviderType, board, catalog]);

  const stepAccountOptions = useMemo(() => {
    return comboAccountsForProviderType(authFiles, stepProviderType).map((option) =>
      option.value === COMBO_ACCOUNT_AUTO
        ? { ...option, label: t('api_manager.combos.account_auto') }
        : option
    );
  }, [authFiles, stepProviderType, t]);

  const providerIcon = stepProviderType ? getAuthFileIcon(stepProviderType, resolvedTheme) : null;

  const fallbackModelOptions = useMemo(() => {
    const seen = new Set<string>(modelOptions);
    for (const combo of combos) {
      for (const member of combo.members ?? []) {
        if (member.model) seen.add(member.model);
      }
    }
    return Array.from(seen);
  }, [combos, modelOptions]);

  const fallbackCredentialOptions = useMemo(() => {
    const seen = new Set<string>(credentialOptions);
    for (const combo of combos) {
      for (const member of combo.members ?? []) {
        if (member.credential) seen.add(member.credential);
      }
    }
    return Array.from(seen);
  }, [combos, credentialOptions]);

  const resetStepDraft = useCallback(() => {
    setStepProviderType('');
    setStepModel('');
    setStepCredential(COMBO_ACCOUNT_AUTO);
  }, []);

  const openForm = (next: FormState) => {
    resetStepDraft();
    setForm(next);
  };

  const closeForm = () => {
    setForm(null);
    resetStepDraft();
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await apiManagerCombosApi.list();
      setCombos(list);
      onCombosLoaded?.(list);
    } catch (error) {
      showNotification(getErrorMessage(error, t('api_manager.combos.load_error')), 'error');
    } finally {
      setLoading(false);
    }
  }, [onCombosLoaded, showNotification, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const patchForm = (patch: Partial<FormState>) =>
    setForm((prev) => (prev ? { ...prev, ...patch } : prev));

  const patchMember = (index: number, patch: Partial<ComboMember>) =>
    setForm((prev) =>
      prev
        ? {
            ...prev,
            members: prev.members.map((m, i) => (i === index ? { ...m, ...patch } : m)),
          }
        : prev
    );

  const removeMember = (index: number) =>
    setForm((prev) =>
      prev ? { ...prev, members: prev.members.filter((_, i) => i !== index) } : prev
    );

  const moveMember = (index: number, direction: 'up' | 'down') =>
    setForm((prev) => {
      if (!prev) return prev;
      const target = direction === 'up' ? index - 1 : index + 1;
      if (target < 0 || target >= prev.members.length) return prev;
      const members = [...prev.members];
      [members[index], members[target]] = [members[target], members[index]];
      return { ...prev, members };
    });

  const handleProviderTypeChange = (value: string) => {
    setStepProviderType(value);
    setStepModel('');
    setStepCredential(COMBO_ACCOUNT_AUTO);
  };

  const handleModelChange = (value: string) => {
    setStepModel(value);
    setStepCredential(COMBO_ACCOUNT_AUTO);
  };

  const addStep = () => {
    if (!form) return;
    const model = stepModel.trim();
    if (!model) return;
    const next = comboMemberFromStep({
      model,
      credential: stepCredential,
    });
    const duplicate = form.members.some(
      (member) => member.model === next.model && member.credential === next.credential
    );
    if (duplicate) {
      showNotification(t('api_manager.combos.duplicate_step'), 'warning');
      return;
    }
    patchForm({ members: [...form.members, next] });
    setStepModel('');
    setStepCredential(COMBO_ACCOUNT_AUTO);
  };

  const handleSubmit = async () => {
    if (!form) return;
    if (!form.name.trim()) {
      showNotification(t('api_manager.combos.name_required'), 'error');
      return;
    }
    const dailyTokenLimit = parseComboLimit(form.dailyTokenLimit);
    if (!dailyTokenLimit.ok) {
      showNotification(t('api_manager.keys.combo_daily_token_limit_invalid'), 'error');
      return;
    }
    const members = form.members.filter((m) => m.model.trim());
    if (members.length === 0) {
      showNotification(t('api_manager.combos.members_required'), 'error');
      return;
    }

    setSubmitting(true);
    try {
      const body: CreateComboInput = {
        id: form.slug.trim() || (form.id ?? slugifyComboName(form.name)),
        name: form.name.trim(),
        strategy: form.strategy,
        enabled: form.enabled,
        members,
        options: { ...form.options, daily_token_limit: dailyTokenLimit.value ?? 0 },
      };
      const result = form.id
        ? await apiManagerCombosApi.update(form.id, body)
        : await apiManagerCombosApi.create(body);
      showNotification(
        form.id ? t('api_manager.combos.updated') : t('api_manager.combos.created'),
        'success'
      );
      if (result.warnings?.length) {
        showNotification(result.warnings.join('\n'), 'warning');
      }
      setForm(null);
      resetStepDraft();
      await load();
    } catch (error) {
      showNotification(getErrorMessage(error, t('api_manager.combos.save_error')), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = (combo: ApiManagerCombo) => {
    showConfirmation({
      title: t('api_manager.combos.delete'),
      message: t('api_manager.combos.delete_confirm', { name: combo.name }),
      variant: 'danger',
      confirmText: t('api_manager.combos.delete'),
      onConfirm: async () => {
        try {
          await apiManagerCombosApi.delete(combo.id);
          showNotification(t('api_manager.combos.deleted'), 'success');
          await load();
        } catch (error) {
          showNotification(getErrorMessage(error, t('api_manager.combos.save_error')), 'error');
        }
      },
    });
  };

  const handleDryRun = async (combo: ApiManagerCombo) => {
    try {
      const result = await apiManagerCombosApi.dryRun(combo.id);
      const text = t('api_manager.combos.dry_run_result', {
        model: result.model || '-',
        credential: result.credential || '-',
      });
      setDryRunText(`${combo.name}: ${text}`);
      showNotification(text, 'success');
    } catch (error) {
      showNotification(getErrorMessage(error, t('api_manager.combos.dry_run_error')), 'error');
    }
  };

  const handleCopyEntrypoint = async () => {
    const copied = await copyToClipboard(entrypointUrl);
    if (!copied) {
      showNotification(t('notification.copy_failed'), 'error');
      return;
    }
    setEntrypointCopied(true);
    if (entrypointCopyTimerRef.current !== null) {
      window.clearTimeout(entrypointCopyTimerRef.current);
    }
    entrypointCopyTimerRef.current = window.setTimeout(() => setEntrypointCopied(false), 1400);
  };

  const handleCheckEndpoint = async () => {
    setEndpointChecking(true);
    setEndpointCheckFailed(false);
    setEndpointStatus(null);
    const status = await checkComboEntrypoint(entrypointUrl);
    if (status === null) {
      setEndpointCheckFailed(true);
    } else {
      setEndpointStatus(status);
    }
    setEndpointChecking(false);
  };

  // The update endpoint takes the full combo, so the toggle resends it with only `enabled` changed.
  const handleToggle = async (combo: ApiManagerCombo, enabled: boolean) => {
    setTogglingId(combo.id);
    try {
      await apiManagerCombosApi.update(combo.id, {
        name: combo.name,
        strategy: combo.strategy,
        enabled,
        members: combo.members ?? [],
        options: { ...DEFAULT_OPTIONS, ...combo.options },
      });
      showNotification(t('api_manager.combos.updated'), 'success');
      await load();
    } catch (error) {
      showNotification(getErrorMessage(error, t('api_manager.combos.save_error')), 'error');
    } finally {
      setTogglingId(null);
    }
  };

  const accountLabel = (credential: string) =>
    credential ? credential : t('api_manager.combos.account_auto');

  const providerTypeLabel = stepProviderType
    ? getTypeLabel(t, stepProviderType)
    : stepProviderType || '-';

  const stepReady = Boolean(stepProviderType && stepModel.trim());

  const renderSteppedBuilder = () => {
    if (!form) return null;

    return (
      <div className="form-group">
        <label className={styles.fieldLabel}>
          <span>{t('api_manager.combos.members')}</span>
          <FieldHelp html={t('api_manager.combos.help_members')} />
        </label>
        {providerTypeOptions.length === 0 && (
          <p className={styles.hint}>{t('api_manager.combos.no_providers')}</p>
        )}
        <div className={styles.stepGrid}>
          <div className={styles.stepField}>
            <label className={styles.fieldLabel}>
              <span>{t('api_manager.combos.builder_provider')}</span>
              <FieldHelp html={t('api_manager.combos.help_provider')} />
            </label>
            <div className={styles.providerSelect}>
              {providerIcon ? (
                <img src={providerIcon} alt="" className={styles.providerLogo} />
              ) : stepProviderType ? (
                <span className={styles.providerLogoFallback}>
                  {providerTypeLabel.slice(0, 1).toUpperCase()}
                </span>
              ) : null}
              <Select
                value={stepProviderType}
                options={providerTypeOptions}
                onChange={handleProviderTypeChange}
                placeholder={t('api_manager.combos.select_provider')}
                disabled={providerTypeOptions.length === 0}
              />
            </div>
          </div>
          <div className={styles.stepField}>
            <label className={styles.fieldLabel}>
              <span>{t('api_manager.combos.builder_model')}</span>
              <FieldHelp html={t('api_manager.combos.help_model')} />
            </label>
            <Select
              value={stepModel}
              options={stepModelOptions.map((id) => ({ value: id, label: id }))}
              onChange={handleModelChange}
              placeholder={
                !stepProviderType
                  ? t('api_manager.combos.provider_first')
                  : stepModelOptions.length === 0
                    ? t('api_manager.combos.no_models')
                    : t('api_manager.combos.select_model')
              }
              disabled={!stepProviderType || stepModelOptions.length === 0}
            />
          </div>
          <div className={styles.stepField}>
            <label className={styles.fieldLabel}>
              <span>{t('api_manager.combos.builder_account')}</span>
              <FieldHelp html={t('api_manager.combos.help_account')} />
            </label>
            <Select
              value={stepCredential}
              options={stepAccountOptions}
              onChange={setStepCredential}
              placeholder={
                stepModel
                  ? t('api_manager.combos.select_account')
                  : t('api_manager.combos.model_first')
              }
              disabled={!stepModel}
            />
          </div>
        </div>
        {stepProviderType && stepModelOptions.length === 0 && (
          <p className={styles.hint}>{t('api_manager.combos.no_models')}</p>
        )}

        <div className={styles.stepPreview}>
          {stepReady ? (
            <span className={styles.previewChip} title={t('api_manager.combos.step_preview')}>
              {providerTypeLabel}
              <span aria-hidden="true"> / </span>
              {stepModel.trim()}
              <span aria-hidden="true"> / </span>
              {accountLabel(stepCredential)}
            </span>
          ) : (
            <span className={styles.previewEmpty}>{t('api_manager.combos.preview_hint')}</span>
          )}
          <Button size="sm" onClick={addStep} disabled={!stepModel.trim()}>
            {t('api_manager.combos.add_step')}
          </Button>
        </div>

        {form.members.length > 0 && (
          <div className={styles.members}>
            {form.members.map((member, index) => (
              <div
                key={`${member.model}:${member.credential}:${index}`}
                className={styles.memberRow}
              >
                <div className={styles.memberSummary}>
                  <div className={styles.memberModel}>{member.model}</div>
                  <div className={styles.memberAccount}>{accountLabel(member.credential)}</div>
                </div>
                <div className={styles.memberMetrics}>
                  <Input
                    label={t('api_manager.combos.member_weight')}
                    type="number"
                    value={member.weight}
                    onChange={(event) => patchMember(index, { weight: Number(event.target.value) })}
                  />
                  <Input
                    label={t('api_manager.combos.member_priority')}
                    type="number"
                    value={member.priority}
                    onChange={(event) =>
                      patchMember(index, { priority: Number(event.target.value) })
                    }
                  />
                </div>
                <div className={styles.memberActions}>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => moveMember(index, 'up')}
                    disabled={index === 0}
                    aria-label={t('common.move_up')}
                  >
                    ↑
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => moveMember(index, 'down')}
                    disabled={index === form.members.length - 1}
                    aria-label={t('common.move_down')}
                  >
                    ↓
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => removeMember(index)}
                    aria-label={t('api_manager.combos.member_remove')}
                  >
                    ✕
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  const renderFallbackMembers = () => {
    if (!form) return null;
    return (
      <div className="form-group">
        <label>{t('api_manager.combos.members')}</label>
        <div className={styles.members}>
          {form.members.map((member, index) => (
            <div key={index} className={styles.fallbackRow}>
              <AutocompleteInput
                label={t('api_manager.combos.member_model')}
                value={member.model}
                onChange={(value) => patchMember(index, { model: value })}
                options={fallbackModelOptions}
              />
              <AutocompleteInput
                label={t('api_manager.combos.member_credential')}
                value={member.credential}
                onChange={(value) => patchMember(index, { credential: value })}
                options={fallbackCredentialOptions}
              />
              <Input
                label={t('api_manager.combos.member_weight')}
                type="number"
                value={member.weight}
                onChange={(event) => patchMember(index, { weight: Number(event.target.value) })}
              />
              <Input
                label={t('api_manager.combos.member_priority')}
                type="number"
                value={member.priority}
                onChange={(event) => patchMember(index, { priority: Number(event.target.value) })}
              />
              <div className={styles.memberActions}>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => moveMember(index, 'up')}
                  disabled={index === 0}
                  aria-label={t('common.move_up')}
                >
                  ↑
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => moveMember(index, 'down')}
                  disabled={index === form.members.length - 1}
                  aria-label={t('common.move_down')}
                >
                  ↓
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  onClick={() => removeMember(index)}
                  aria-label={t('api_manager.combos.member_remove')}
                >
                  ✕
                </Button>
              </div>
            </div>
          ))}
        </div>
        <Button
          size="sm"
          variant="secondary"
          className={styles.addMember}
          onClick={() =>
            patchForm({
              members: [
                ...form.members,
                comboMemberFromStep({ model: '', credential: COMBO_ACCOUNT_AUTO }),
              ],
            })
          }
        >
          {t('api_manager.combos.member_add')}
        </Button>
      </div>
    );
  };

  return (
    <section className={styles.section}>
      <div className={styles.header}>
        <div className={styles.headerMeta}>
          <h2 className={styles.title}>{t('api_manager.combos.title')}</h2>
        </div>
        <div className={styles.headerActions}>
          <Button size="sm" onClick={() => openForm(emptyForm())}>
            <IconPlus size={14} />
            {t('api_manager.combos.create')}
          </Button>
        </div>
      </div>

      <div className={styles.endpointPanel}>
        <div className={styles.endpointBar}>
          <span className={styles.endpointLabel}>{t('api_manager.combos.endpoint_api')}</span>
          <code className={styles.endpointUrl} title={entrypointUrl}>
            {entrypointUrl}
          </code>
          <div className={styles.endpointActions}>
            <Button size="sm" variant="secondary" onClick={() => void handleCopyEntrypoint()}>
              {entrypointCopied ? <IconCheck size={14} /> : <IconCopy size={14} />}
              {entrypointCopied ? t('auth_login.copied') : t('common.copy')}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => void handleCheckEndpoint()}
              loading={endpointChecking}
            >
              {t('api_manager.combos.test_endpoint')}
            </Button>
          </div>
        </div>

        {endpointCheckFailed && (
          <div className={styles.endpointResult} data-tone="danger">
            {t('api_manager.combos.endpoint_check_failed')}
          </div>
        )}
        {endpointStatus !== null && (
          <div
            className={styles.endpointResult}
            data-tone={endpointStatus < 400 ? 'success' : 'warning'}
          >
            HTTP {endpointStatus}
          </div>
        )}
      </div>

      {dryRunText && <div className={styles.dryRun}>{dryRunText}</div>}

      {loading ? (
        <div className={styles.cards}>
          <Skeleton height={190} />
          <Skeleton height={190} />
        </div>
      ) : combos.length === 0 ? (
        <EmptyState title={t('api_manager.combos.empty')} />
      ) : (
        <div className={styles.cards}>
          {combos.map((combo) => {
            const usage = summarizeComboUsage(combo.usage);
            const statusData = statusBarDataFromRecentRequests(combo.usage?.recent_requests ?? []);
            const memberModels = (combo.members ?? []).map((member) => member.model);
            return (
              <article
                key={combo.id}
                className={styles.card}
                data-disabled={combo.enabled ? undefined : true}
              >
                <header className={styles.cardHead}>
                  <h3 className={styles.identity}>
                    <span className={styles.strategyBadge}>
                      {t(comboStrategyLabelKey(combo.strategy), { defaultValue: combo.strategy })}
                    </span>
                    <span className={styles.name} title={combo.name}>
                      {combo.name}
                    </span>
                    <code className={styles.idValue} title={combo.id}>
                      {combo.id}
                    </code>
                  </h3>
                </header>

                <div className={styles.metaRow}>
                  <span className={styles.metaPill}>
                    <span className={styles.metaPillLabel}>
                      {t('api_manager.combos.usage_tokens')}
                    </span>
                    {metricFormatter.format(usage.tokens)}
                  </span>
                  <span className={styles.metaPill} data-tone="money">
                    <span className={styles.metaPillLabel}>
                      {t('api_manager.combos.usage_price')}
                    </span>
                    ${usage.cost.toFixed(4)}
                  </span>
                </div>

                <div className={styles.health}>
                  <div className={styles.healthHead}>
                    <span className={styles.healthLabel}>
                      {t('api_manager.combos.usage_requests')}
                    </span>
                    <span className={styles.healthCounts}>
                      <span className={styles.countOk} data-live={usage.success > 0 || undefined}>
                        {t('api_manager.combos.usage_success')}{' '}
                        {metricFormatter.format(usage.success)}
                      </span>
                      <span className={styles.countFail} data-live={usage.failure > 0 || undefined}>
                        {t('api_manager.combos.usage_failure')}{' '}
                        {metricFormatter.format(usage.failure)}
                      </span>
                    </span>
                  </div>
                  <ProviderStatusBar statusData={statusData} styles={authFileCardStyles} />
                </div>

                <div className={styles.memberListRow}>
                  <span className={styles.memberLabel}>
                    {t('api_manager.combos.member_count', { count: combo.members?.length ?? 0 })}
                  </span>
                  <ul className={styles.memberList}>
                    {memberModels.map((model, index) => (
                      <li key={`${model}-${index}`}>{model}</li>
                    ))}
                  </ul>
                </div>

                <footer className={styles.actions}>
                  <div className={styles.actionsMain}>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => openForm(formFromCombo(combo))}
                    >
                      <IconPencil size={14} />
                      {t('api_manager.combos.edit')}
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      className={styles.iconButton}
                      onClick={() => void handleDryRun(combo)}
                      title={t('api_manager.combos.dry_run')}
                      aria-label={t('api_manager.combos.dry_run')}
                    >
                      <IconSatellite size={15} />
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      className={styles.iconButton}
                      onClick={() => handleDelete(combo)}
                      title={t('api_manager.combos.delete')}
                      aria-label={t('api_manager.combos.delete')}
                    >
                      <IconTrash2 size={15} />
                    </Button>
                  </div>
                  <div className={styles.toggleWrap}>
                    <span className={styles.toggleLabel}>{t('api_manager.combos.enabled')}</span>
                    <ToggleSwitch
                      ariaLabel={`${t('api_manager.combos.enabled')}: ${combo.name}`}
                      checked={combo.enabled}
                      disabled={togglingId === combo.id}
                      onChange={(value) => void handleToggle(combo, value)}
                    />
                  </div>
                </footer>
              </article>
            );
          })}
        </div>
      )}

      {form && (
        <Sheet
          open
          onClose={closeForm}
          closeDisabled={submitting}
          size="lg"
          eyebrow={t('api_manager.combos.title')}
          title={form.id ? t('api_manager.combos.edit') : t('api_manager.combos.create')}
          footer={
            <>
              <button
                type="button"
                className={`${sheetForm.footerBtn} ${sheetForm.footerBtnGhost}`}
                onClick={closeForm}
                disabled={submitting}
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                className={`${sheetForm.footerBtn} ${sheetForm.footerBtnPrimary}`}
                onClick={() => void handleSubmit()}
                disabled={submitting || !comboCanSubmit(form.members)}
              >
                {submitting ? <IconLoader2 size={14} /> : form.id ? null : <IconPlus size={14} />}
                {form.id ? t('common.save') : t('api_manager.combos.create')}
              </button>
            </>
          }
        >
          <div className={`${styles.formSync} stack`}>
            <div className={styles.formRow}>
              <div className={styles.stepField}>
                <label className={styles.fieldLabel}>
                  <span>{t('api_manager.combos.name')}</span>
                  <FieldHelp html={t('api_manager.combos.help_name')} />
                </label>
                <Input
                  value={form.name}
                  onChange={(event) => patchForm({ name: event.target.value })}
                  placeholder={t('api_manager.combos.name_placeholder')}
                />
              </div>
              <div className={styles.stepField}>
                <label className={styles.fieldLabel}>
                  <span>{t('api_manager.combos.id')}</span>
                </label>
                <Input
                  value={form.slug}
                  onChange={(event) => patchForm({ slug: event.target.value })}
                  placeholder={form.id ?? (slugifyComboName(form.name) || 'coding-medium')}
                />
              </div>
              <div className={styles.stepField}>
                <label className={styles.fieldLabel}>
                  <span>{t('api_manager.combos.strategy')}</span>
                  <FieldHelp html={t('api_manager.combos.help_strategy')} />
                </label>
                <Select
                  value={form.strategy}
                  options={strategyOptions}
                  onChange={(value) => patchForm({ strategy: value })}
                />
              </div>
              <div className={styles.headerThird}>
                <label className={sheetForm.checkboxRow}>
                  <input
                    type="checkbox"
                    className={sheetForm.checkboxBox}
                    checked={form.enabled}
                    onChange={(event) => patchForm({ enabled: event.target.checked })}
                  />
                  <span className={sheetForm.checkboxText}>
                    <span>{t('api_manager.combos.enabled')}</span>
                  </span>
                </label>
              </div>
            </div>

            <div className={styles.stepField}>
              <Input
                label={t('api_manager.combos.daily_token_limit')}
                hint={t('api_manager.combos.daily_token_limit_hint')}
                inputMode="numeric"
                value={form.dailyTokenLimit}
                placeholder={t('api_manager.keys.combo_daily_token_limit_placeholder')}
                onChange={(event) => patchForm({ dailyTokenLimit: event.target.value })}
              />
            </div>

            {useSteppedBuilder ? renderSteppedBuilder() : renderFallbackMembers()}

            <Collapsible label={t('api_manager.combos.options')} defaultOpen={false}>
              <div className={styles.optionsRow}>
                <div className={styles.stepField}>
                  <label className={styles.fieldLabel}>
                    <span>{t('api_manager.combos.sticky_limit')}</span>
                    <FieldHelp html={t('api_manager.combos.help_sticky_limit')} />
                  </label>
                  <Input
                    type="number"
                    value={form.options.sticky_round_robin_limit}
                    onChange={(event) =>
                      patchForm({
                        options: {
                          ...form.options,
                          sticky_round_robin_limit: Number(event.target.value),
                        },
                      })
                    }
                  />
                </div>
                <div className={styles.stepField}>
                  <label className={styles.fieldLabel}>
                    <span>{t('api_manager.combos.credential_strategy')}</span>
                    <FieldHelp html={t('api_manager.combos.help_credential_strategy')} />
                  </label>
                  <Select
                    value={form.options.credential_strategy ?? ''}
                    options={CREDENTIAL_STRATEGIES.map((value) => ({
                      value,
                      label: t(`api_manager.combos.credential_strategy_${value || 'default'}`),
                    }))}
                    onChange={(value) =>
                      patchForm({
                        options: {
                          ...form.options,
                          credential_strategy: value as ComboOptions['credential_strategy'],
                        },
                      })
                    }
                    ariaLabel={t('api_manager.combos.credential_strategy')}
                  />
                </div>
                <div className={styles.stepField}>
                  <label className={styles.fieldLabel}>
                    <span>{t('api_manager.combos.stall_failover')}</span>
                    <FieldHelp html={t('api_manager.combos.help_stall_failover')} />
                  </label>
                  <label className={`${sheetForm.checkboxRow} ${styles.checkField}`}>
                    <input
                      type="checkbox"
                      className={sheetForm.checkboxBox}
                      checked={form.options.stall_failover ?? false}
                      onChange={(event) =>
                        patchForm({
                          options: { ...form.options, stall_failover: event.target.checked },
                        })
                      }
                      aria-label={t('api_manager.combos.stall_failover')}
                    />
                  </label>
                </div>
                <div className={styles.stepField}>
                  <label className={styles.fieldLabel}>
                    <span>{t('api_manager.combos.skip_cooldown')}</span>
                    <FieldHelp html={t('api_manager.combos.help_skip_cooldown')} />
                  </label>
                  <label className={`${sheetForm.checkboxRow} ${styles.checkField}`}>
                    <input
                      type="checkbox"
                      className={sheetForm.checkboxBox}
                      checked={form.options.skip_cooldown}
                      onChange={(event) =>
                        patchForm({
                          options: { ...form.options, skip_cooldown: event.target.checked },
                        })
                      }
                      aria-label={t('api_manager.combos.skip_cooldown')}
                    />
                  </label>
                </div>
                <div className={styles.stepField}>
                  <label className={styles.fieldLabel}>
                    <span>{t('api_manager.combos.cost_basis')}</span>
                    <FieldHelp html={t('api_manager.combos.help_cost_basis')} />
                  </label>
                  <Input
                    value={form.options.cost_basis}
                    onChange={(event) =>
                      patchForm({ options: { ...form.options, cost_basis: event.target.value } })
                    }
                  />
                </div>
              </div>
            </Collapsible>
          </div>
        </Sheet>
      )}
    </section>
  );
}
