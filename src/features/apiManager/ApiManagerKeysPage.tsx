/**
 * API Manager keys page with status/search filters and modal-based create/edit flows.
 */

import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Sheet } from '@/components/ui/Sheet';
import { Select } from '@/components/ui/Select';
import { Skeleton } from '@/components/ui/Skeleton';
import { TagSelect } from '@/components/ui/TagSelect';
import {
  IconAlertTriangle,
  IconCheck,
  IconCopy,
  IconEye,
  IconFilterAll,
  IconKey,
  IconLoader2,
  IconPencil,
  IconPlus,
  IconRefreshCw,
  IconSearch,
  IconShield,
  IconX,
} from '@/components/ui/icons';
import {
  apiManagerCombosApi,
  apiManagerKeysApi,
  type AccessSchedule,
  type ApiManagerCombo,
  type ApiManagerKey,
  type ApiManagerKeyUsage,
  type ApiManagerKeyUsageBucket,
  type CreateApiManagerKeyInput,
  type UpdateApiManagerKeyInput,
} from '@/services/api';
import { buildRoutingBoard, routingApi } from '@/services/api/routing';
import { PageMeta, type PageMetaItem } from '@/components/common/PageMeta';
import { PageSection } from '@/components/common/PageSection';
import { StatStrip, type StatItem } from '@/components/common/StatStrip';
import { useRevealGroup } from '@/hooks/motion';
import { useConfigStore, useNotificationStore } from '@/stores';
import type { RoutingBoard, RoutingModelCatalog } from '@/types/routing';
import { getErrorMessage } from '@/utils/helpers';
import { copyToClipboard } from '@/utils/clipboard';
import { formatCompactNumber, formatPercent } from '@/utils/format';
import { Meter } from '@/features/dashboard/components/Meter';
import {
  boostedComboLimit,
  COMBO_BOOST_PERCENTS,
  comboLimitBody,
  type ComboUsageRow,
  comboUsageRows,
  formatComboLimit,
  limitCombos,
  parseComboLimit,
} from './comboLimits';
import {
  collectModelOptions,
  neededChannels,
  neededCredentialModels,
} from '@/features/routing/logic';
import {
  KEY_ENDPOINT_OPTIONS,
  KEY_SCOPE_OPTIONS,
  SCHEDULE_DAY_OPTIONS,
  emptyAccessSchedule,
  filterApiManagerKeys,
  fromLocalDateTimeInputValue,
  mergeEndpointToggle,
  mergeScopeToggle,
  toLocalDateTimeInputValue,
  toggleScheduleDay,
  unknownEndpointValues,
  unknownScopeValues,
  type KeyListStatusFilter,
} from './keyAccessOptions';
import form from '@/features/providers/sheets/forms/sharedForm.module.scss';
import styles from './ApiManagerKeysPage.module.scss';

const MODEL_ACCESS_MODES = ['all', 'allowlist', 'blocklist'] as const;
const CATALOG_SCOPES = ['all', 'combos', 'models'] as const;
const LIST_FILTERS: KeyListStatusFilter[] = ['all', 'active', 'inactive', 'revoked'];
const EMPTY_CATALOG: RoutingModelCatalog = { channels: {}, credentials: {} };

interface KeyFormState {
  name: string;
  model_access_mode: string;
  allowed_models: string[];
  blocked_models: string[];
  allowed_combos: string[];
  ip_allowlist: string[];
  scopes: string[];
  catalog_scope: string;
  allowed_endpoints: string[];
  max_requests_per_minute: string;
  max_requests_per_day: string;
  daily_usage_limit_usd: string;
  combo_daily_token_limits: Record<string, string>;
  weekly_usage_limit_usd: string;
  max_devices: string;
  usage_limit_enabled: boolean;
  is_active: boolean;
  is_banned: boolean;
  expires_at: string;
  access_schedule: AccessSchedule;
}

function emptyForm(): KeyFormState {
  return {
    name: '',
    model_access_mode: 'all',
    allowed_models: [],
    blocked_models: [],
    allowed_combos: [],
    ip_allowlist: [],
    scopes: ['self:usage'],
    catalog_scope: 'all',
    allowed_endpoints: [],
    max_requests_per_minute: '',
    max_requests_per_day: '',
    daily_usage_limit_usd: '',
    combo_daily_token_limits: {},
    weekly_usage_limit_usd: '',
    max_devices: '',
    usage_limit_enabled: false,
    is_active: true,
    is_banned: false,
    expires_at: '',
    access_schedule: emptyAccessSchedule(),
  };
}

function formFromKey(key: ApiManagerKey, locale: string): KeyFormState {
  const numStr = (n: number | null | undefined) => (n === null || n === undefined ? '' : String(n));
  return {
    name: key.name,
    model_access_mode: key.model_access_mode || 'all',
    allowed_models: [...key.allowed_models],
    blocked_models: [...key.blocked_models],
    allowed_combos: [...key.allowed_combos],
    ip_allowlist: [...key.ip_allowlist],
    scopes: [...key.scopes],
    catalog_scope: key.catalog_scope || 'all',
    allowed_endpoints: [...key.allowed_endpoints],
    max_requests_per_minute: numStr(key.max_requests_per_minute),
    max_requests_per_day: numStr(key.max_requests_per_day),
    daily_usage_limit_usd: numStr(key.daily_usage_limit_usd),
    combo_daily_token_limits: Object.fromEntries(
      Object.entries(key.combo_daily_token_limits ?? {}).map(([id, limit]) => [
        id,
        limit > 0 ? formatComboLimit(limit, locale) : '',
      ])
    ),
    weekly_usage_limit_usd: numStr(key.weekly_usage_limit_usd),
    max_devices: numStr(key.max_devices),
    usage_limit_enabled: key.usage_limit_enabled,
    // One switch: a legacy banned key opens as inactive and saving clears the ban flag.
    is_active: key.is_active && !key.is_banned,
    is_banned: false,
    expires_at: toLocalDateTimeInputValue(key.expires_at),
    access_schedule: {
      enabled: key.access_schedule?.enabled ?? false,
      from: key.access_schedule?.from ?? '',
      until: key.access_schedule?.until ?? '',
      days: [...(key.access_schedule?.days ?? [])],
      tz: key.access_schedule?.tz ?? '',
    },
  };
}

function nullNum(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
}

function modeIcon(mode: (typeof MODEL_ACCESS_MODES)[number]): ReactNode {
  const props = { size: 14 };
  if (mode === 'all') return <IconFilterAll {...props} />;
  if (mode === 'allowlist') return <IconCheck {...props} />;
  return <IconShield {...props} />;
}

type Translate = (key: string, opts?: Record<string, unknown>) => string;
type SetField = <K extends keyof KeyFormState>(key: K, value: KeyFormState[K]) => void;

function Field({
  label,
  htmlFor,
  hint,
  children,
}: {
  label: string;
  htmlFor?: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className={form.field}>
      <label className={form.label} htmlFor={htmlFor}>
        {label}
        {hint && <span className={form.labelHint}> · {hint}</span>}
      </label>
      {children}
    </div>
  );
}

function TextField({
  id,
  label,
  value,
  onChange,
  type = 'text',
  placeholder,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  placeholder?: string;
}) {
  return (
    <Field label={label} htmlFor={id}>
      <input
        id={id}
        className={form.input}
        type={type}
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
    </Field>
  );
}

function ComboLimitEditor({
  combos,
  values,
  onChange,
  t,
  locale,
  idPrefix,
}: {
  combos: string[];
  values: Record<string, string>;
  onChange: (next: Record<string, string>) => void;
  t: Translate;
  locale: string;
  idPrefix: string;
}) {
  const [touched, setTouched] = useState<Set<string>>(() => new Set());
  const titleId = `${idPrefix}-title`;
  const hintId = `${idPrefix}-hint`;
  const update = (id: string, value: string) => onChange({ ...values, [id]: value });

  return (
    <section className={styles.comboLimits} aria-labelledby={titleId} aria-describedby={hintId}>
      <div>
        <h4 id={titleId} className={styles.comboLimitsTitle}>
          {t('api_manager.keys.combo_daily_token_limits')}
        </h4>
        <p id={hintId} className={styles.comboLimitsHint}>
          {t('api_manager.keys.combo_daily_token_limits_hint')}
        </p>
      </div>

      {combos.length === 0 ? (
        <p className={styles.comboLimitsEmpty}>
          {t('api_manager.keys.combo_daily_token_limits_empty')}
        </p>
      ) : (
        <ul className={styles.comboLimitList}>
          {combos.map((id, index) => {
            const raw = Object.prototype.hasOwnProperty.call(values, id) ? values[id] : '';
            const parsed = parseComboLimit(raw);
            const invalid = touched.has(id) && !parsed.ok;
            const inputId = `${idPrefix}-input-${index}`;
            const errorId = `${idPrefix}-error-${index}`;

            return (
              <li
                key={id}
                className={`${styles.comboLimitRow} ${invalid ? styles.comboLimitRowInvalid : ''}`}
              >
                <label htmlFor={inputId} className={styles.comboLimitName}>
                  <code>{id}</code>
                </label>
                <div className={styles.comboLimitControl}>
                  <div className={styles.comboLimitInputWrap}>
                    <input
                      id={inputId}
                      className={`${form.input} ${styles.comboLimitInput}`}
                      type="text"
                      inputMode="numeric"
                      autoComplete="off"
                      spellCheck={false}
                      value={raw}
                      placeholder={t('api_manager.keys.combo_limit_inherit')}
                      aria-describedby={invalid ? `${hintId} ${errorId}` : hintId}
                      aria-invalid={invalid || undefined}
                      onChange={(event) => update(id, event.target.value)}
                      onBlur={() => {
                        if (!touched.has(id)) setTouched(new Set(touched).add(id));
                        if (parsed.ok) {
                          update(
                            id,
                            parsed.value === null ? '' : formatComboLimit(parsed.value, locale)
                          );
                        }
                      }}
                    />
                    <span className={styles.comboLimitUnit} aria-hidden="true">
                      {t('api_manager.keys.combo_daily_token_limit_unit')}
                    </span>
                  </div>
                  <button
                    type="button"
                    className={styles.comboLimitClear}
                    onClick={() => {
                      update(id, '');
                      document.getElementById(inputId)?.focus();
                    }}
                    disabled={raw.trim() === ''}
                    aria-label={t('api_manager.keys.combo_daily_token_limit_clear', { combo: id })}
                    title={t('api_manager.keys.combo_daily_token_limit_clear', { combo: id })}
                  >
                    <IconX size={16} aria-hidden="true" />
                  </button>
                </div>
                <p id={errorId} className={styles.comboLimitError} aria-live="polite">
                  {invalid ? t('api_manager.keys.combo_daily_token_limit_invalid') : null}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function CheckRow({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
}) {
  return (
    <label className={form.checkboxRow}>
      <input
        type="checkbox"
        className={form.checkboxBox}
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span className={form.checkboxText}>
        <span>{label}</span>
      </span>
    </label>
  );
}

function FormSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={form.section}>
      <h3 className={form.sectionTitle}>{title}</h3>
      {children}
    </section>
  );
}

function ChipList({ values, onRemove }: { values: string[]; onRemove: (value: string) => void }) {
  if (values.length === 0) return null;
  return (
    <div className={styles.chipList}>
      {values.map((v) => (
        <span key={v} className={styles.chip}>
          <code>{v}</code>
          <button
            type="button"
            onClick={() => onRemove(v)}
            aria-label={`remove ${v}`}
            className={styles.chipRemove}
          >
            {'×'}
          </button>
        </span>
      ))}
    </div>
  );
}

function ChipListEditor({
  label,
  values,
  onChange,
  options = [],
  placeholder,
}: {
  label: string;
  values: string[];
  onChange: (next: string[]) => void;
  options?: string[];
  placeholder?: string;
}) {
  return (
    <Field label={label}>
      <TagSelect
        value={values}
        onChange={onChange}
        options={options}
        placeholder={placeholder}
        ariaLabel={label}
      />
    </Field>
  );
}

function ScopeCheckboxList({
  scopes,
  onChange,
  t,
}: {
  scopes: string[];
  onChange: (next: string[]) => void;
  t: Translate;
}) {
  return (
    <Field label={t('api_manager.keys.scopes')}>
      <div className={styles.checkGrid}>
        {KEY_SCOPE_OPTIONS.map((option) => (
          <CheckRow
            key={option.value}
            checked={scopes.includes(option.value)}
            onChange={(checked) => onChange(mergeScopeToggle(scopes, option.value, checked))}
            label={t(option.labelKey)}
          />
        ))}
      </div>
      <ChipList
        values={unknownScopeValues(scopes)}
        onRemove={(scope) => onChange(scopes.filter((item) => item !== scope))}
      />
    </Field>
  );
}

function EndpointCheckboxList({
  endpoints,
  onChange,
  t,
}: {
  endpoints: string[];
  onChange: (next: string[]) => void;
  t: Translate;
}) {
  return (
    <Field
      label={t('api_manager.keys.allowed_endpoints')}
      hint={t('api_manager.keys.endpoints_hint')}
    >
      <div className={styles.checkGrid}>
        {KEY_ENDPOINT_OPTIONS.map((option) => (
          <CheckRow
            key={option.value}
            checked={endpoints.includes(option.value)}
            onChange={(checked) => onChange(mergeEndpointToggle(endpoints, option.value, checked))}
            label={`${t(option.labelKey)} (${option.value})`}
          />
        ))}
      </div>
      <ChipList
        values={unknownEndpointValues(endpoints)}
        onRemove={(endpoint) => onChange(endpoints.filter((item) => item !== endpoint))}
      />
    </Field>
  );
}

function ModelAccessRadios({
  value,
  onChange,
  radioGroupName,
  t,
}: {
  value: string;
  onChange: (value: string) => void;
  radioGroupName: string;
  t: Translate;
}) {
  return (
    <Field label={t('api_manager.keys.mode_legend')}>
      <div className={styles.modeOptions} role="radiogroup">
        {MODEL_ACCESS_MODES.map((mode) => (
          <label
            key={mode}
            className={`${form.sponsorUrlOption} ${value === mode ? form.sponsorUrlOptionActive : ''}`}
          >
            <input
              type="radio"
              name={radioGroupName}
              value={mode}
              checked={value === mode}
              onChange={() => onChange(mode)}
            />
            <span className={styles.modeOptionText}>
              {modeIcon(mode)}
              {t(`api_manager.keys.mode_${mode}`)}
            </span>
          </label>
        ))}
      </div>
    </Field>
  );
}

function CreateKeyFields({
  form: values,
  set,
  t,
  radioGroupName,
}: {
  form: KeyFormState;
  set: SetField;
  t: Translate;
  radioGroupName: string;
}) {
  const fid = useId();
  return (
    <div className={form.form}>
      <TextField
        id={`${fid}-name`}
        label={t('api_manager.keys.name')}
        value={values.name}
        onChange={(v) => set('name', v)}
        placeholder={t('api_manager.keys.name_placeholder')}
      />
      <ModelAccessRadios
        value={values.model_access_mode}
        onChange={(v) => set('model_access_mode', v)}
        radioGroupName={radioGroupName}
        t={t}
      />
      <ScopeCheckboxList scopes={values.scopes} onChange={(next) => set('scopes', next)} t={t} />
    </div>
  );
}

function EditKeyFields({
  form: values,
  set,
  t,
  locale,
  comboOptions = [],
  modelOptions = [],
  radioGroupName,
}: {
  form: KeyFormState;
  set: SetField;
  t: Translate;
  locale: string;
  comboOptions?: string[];
  modelOptions?: string[];
  radioGroupName: string;
}) {
  const fid = useId();
  const editableCombos = limitCombos(values.allowed_combos, comboOptions);
  const catalogOptions = CATALOG_SCOPES.map((value) => ({
    value,
    label: t(`api_manager.keys.catalog_scope_${value}`),
  }));

  const setSchedule = <K extends keyof AccessSchedule>(key: K, value: AccessSchedule[K]) => {
    set('access_schedule', { ...values.access_schedule, [key]: value });
  };

  const numberField = (
    key:
      | 'max_requests_per_minute'
      | 'max_requests_per_day'
      | 'max_devices'
      | 'daily_usage_limit_usd'
      | 'weekly_usage_limit_usd'
  ) => (
    <TextField
      key={key}
      id={`${fid}-${key}`}
      type="number"
      label={t(`api_manager.keys.${key}`)}
      value={values[key]}
      onChange={(v) => set(key, v)}
    />
  );

  return (
    <div className={form.form}>
      <FormSection title={t('api_manager.keys.section_general')}>
        <TextField
          id={`${fid}-name`}
          label={t('api_manager.keys.name')}
          value={values.name}
          onChange={(v) => set('name', v)}
          placeholder={t('api_manager.keys.name_placeholder')}
        />
        <div className={form.fieldRow}>
          <Field label={t('api_manager.keys.catalog_scope')}>
            <Select
              className={styles.fieldSelect}
              value={values.catalog_scope}
              options={catalogOptions}
              onChange={(value) => set('catalog_scope', value)}
            />
          </Field>
          <TextField
            id={`${fid}-expires`}
            type="datetime-local"
            label={t('api_manager.keys.expires_at')}
            value={values.expires_at}
            onChange={(v) => set('expires_at', v)}
          />
        </div>
        <CheckRow
          checked={values.is_active}
          onChange={(next) => set('is_active', next)}
          label={t('api_manager.keys.active')}
        />
        <ScopeCheckboxList scopes={values.scopes} onChange={(next) => set('scopes', next)} t={t} />
      </FormSection>

      <hr className={form.divider} />

      <FormSection title={t('api_manager.keys.section_models')}>
        <ModelAccessRadios
          value={values.model_access_mode}
          onChange={(v) => set('model_access_mode', v)}
          radioGroupName={radioGroupName}
          t={t}
        />
        {values.model_access_mode === 'allowlist' && (
          <ChipListEditor
            label={t('api_manager.keys.allowed_models')}
            values={values.allowed_models}
            onChange={(next) => set('allowed_models', next)}
            options={modelOptions}
            placeholder={t('api_manager.keys.model_placeholder')}
          />
        )}
        {values.model_access_mode === 'blocklist' && (
          <ChipListEditor
            label={t('api_manager.keys.blocked_models')}
            values={values.blocked_models}
            onChange={(next) => set('blocked_models', next)}
            options={modelOptions}
            placeholder={t('api_manager.keys.model_placeholder')}
          />
        )}
        <ChipListEditor
          label={t('api_manager.keys.allowed_combos')}
          values={values.allowed_combos}
          onChange={(next) => set('allowed_combos', next)}
          options={comboOptions}
          placeholder={t('api_manager.keys.combo_placeholder')}
        />
      </FormSection>

      <hr className={form.divider} />

      <FormSection title={t('api_manager.keys.section_limits')}>
        <div className={form.fieldRow}>
          {numberField('max_requests_per_minute')}
          {numberField('max_requests_per_day')}
        </div>
        <div className={form.fieldRow}>
          {numberField('daily_usage_limit_usd')}
          {numberField('weekly_usage_limit_usd')}
        </div>
        <div className={form.fieldRow}>{numberField('max_devices')}</div>
        <ComboLimitEditor
          combos={editableCombos}
          values={values.combo_daily_token_limits}
          onChange={(next) => set('combo_daily_token_limits', next)}
          t={t}
          locale={locale}
          idPrefix={`${fid}-combo-limit`}
        />
        <CheckRow
          checked={values.usage_limit_enabled}
          onChange={(next) => set('usage_limit_enabled', next)}
          label={t('api_manager.keys.usage_limit_enabled')}
        />
      </FormSection>

      <hr className={form.divider} />

      <FormSection title={t('api_manager.keys.section_access')}>
        <ChipListEditor
          label={t('api_manager.keys.ip_allowlist')}
          values={values.ip_allowlist}
          onChange={(next) => set('ip_allowlist', next)}
          placeholder={t('api_manager.keys.ip_placeholder')}
        />
        <EndpointCheckboxList
          endpoints={values.allowed_endpoints}
          onChange={(next) => set('allowed_endpoints', next)}
          t={t}
        />
        <div className={form.entryCard}>
          <CheckRow
            checked={values.access_schedule.enabled}
            onChange={(next) => setSchedule('enabled', next)}
            label={t('api_manager.keys.schedule_enabled')}
          />
          {values.access_schedule.enabled && (
            <>
              <div className={styles.scheduleGrid}>
                <TextField
                  id={`${fid}-from`}
                  type="time"
                  label={t('api_manager.keys.schedule_from')}
                  value={values.access_schedule.from}
                  onChange={(v) => setSchedule('from', v)}
                />
                <TextField
                  id={`${fid}-until`}
                  type="time"
                  label={t('api_manager.keys.schedule_until')}
                  value={values.access_schedule.until}
                  onChange={(v) => setSchedule('until', v)}
                />
                <TextField
                  id={`${fid}-tz`}
                  label={t('api_manager.keys.schedule_tz')}
                  value={values.access_schedule.tz}
                  onChange={(v) => setSchedule('tz', v)}
                  placeholder="UTC"
                />
              </div>
              <Field label={t('api_manager.keys.schedule_days')}>
                <div className={styles.checkGrid}>
                  {SCHEDULE_DAY_OPTIONS.map((day) => (
                    <CheckRow
                      key={day.value}
                      checked={values.access_schedule.days.includes(day.value)}
                      onChange={(checked) =>
                        setSchedule(
                          'days',
                          toggleScheduleDay(values.access_schedule.days, day.value, checked)
                        )
                      }
                      label={t(day.labelKey)}
                    />
                  ))}
                </div>
              </Field>
            </>
          )}
        </div>
      </FormSection>
    </div>
  );
}

function formatUsd(value: number): string {
  if (!value) return '$0';
  return `$${value.toFixed(value < 0.01 ? 4 : 2)}`;
}

const fullNumber = (value: number) => value.toLocaleString();

/** Day buckets start at UTC midnight, so render them as UTC dates to avoid a shifted time. */
function formatBucketWindow(bucket: ApiManagerKeyUsageBucket): string {
  if (!bucket.window_start) return '-';
  const date = new Date(bucket.window_start);
  if (bucket.bucket === 'day') {
    return date.toLocaleDateString(undefined, {
      timeZone: 'UTC',
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    });
  }
  return date.toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function UsageModal({
  keyItem,
  onClose,
  t,
}: {
  keyItem: ApiManagerKey;
  onClose: () => void;
  t: (key: string, opts?: Record<string, unknown>) => string;
}) {
  const [usage, setUsage] = useState<ApiManagerKeyUsage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    apiManagerKeysApi
      .usage(keyItem.id)
      .then((data) => {
        if (active) setUsage(data);
      })
      .catch((err) => {
        if (active) setError(getErrorMessage(err, t('api_manager.keys.usage_error')));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [keyItem.id, t]);

  // Newest window first.
  const buckets = useMemo(
    () => [...(usage?.buckets ?? [])].sort((a, b) => b.window_start.localeCompare(a.window_start)),
    [usage]
  );

  const totals = useMemo(
    () =>
      buckets.reduce(
        (acc, b) => {
          acc.requests += b.requests_ok + b.requests_err;
          acc.errors += b.requests_err;
          acc.tokensIn += b.tokens_in;
          acc.tokensOut += b.tokens_out;
          acc.cost += b.cost_usd;
          acc.peakTokens = Math.max(acc.peakTokens, b.tokens_in + b.tokens_out);
          return acc;
        },
        { requests: 0, errors: 0, tokensIn: 0, tokensOut: 0, cost: 0, peakTokens: 0 }
      ),
    [buckets]
  );

  const deviceLabel =
    keyItem.max_devices !== null && keyItem.max_devices !== undefined
      ? `${usage?.device_count ?? 0} / ${keyItem.max_devices}`
      : String(usage?.device_count ?? 0);

  return (
    <Modal
      open
      onClose={onClose}
      title={`${t('api_manager.keys.usage')} · ${keyItem.name}`}
      width={760}
    >
      {loading ? (
        <div className="stack" style={{ gap: 8 }}>
          <Skeleton height={64} />
          <Skeleton height={32} />
          <Skeleton height={32} />
        </div>
      ) : error ? (
        <div className="error-box">{error}</div>
      ) : (
        <div className="stack" style={{ gap: 16 }}>
          <div className={styles.usageStats}>
            <UsageStat
              label={t('api_manager.keys.usage_requests')}
              value={formatCompactNumber(totals.requests)}
              title={fullNumber(totals.requests)}
              note={
                totals.errors > 0
                  ? `${fullNumber(totals.errors)} ${t('api_manager.keys.usage_errors')}`
                  : undefined
              }
            />
            <UsageStat
              label={t('api_manager.keys.usage_tokens_in')}
              value={formatCompactNumber(totals.tokensIn)}
              title={fullNumber(totals.tokensIn)}
            />
            <UsageStat
              label={t('api_manager.keys.usage_tokens_out')}
              value={formatCompactNumber(totals.tokensOut)}
              title={fullNumber(totals.tokensOut)}
            />
            <UsageStat
              label={t('api_manager.keys.usage_price')}
              value={formatUsd(totals.cost)}
              title={`$${totals.cost.toFixed(6)}`}
              tone="money"
            />
            <UsageStat label={t('api_manager.keys.usage_devices')} value={deviceLabel} />
          </div>

          {buckets.length === 0 ? (
            <div className={styles.usageEmpty}>{t('api_manager.keys.usage_empty')}</div>
          ) : (
            <div className={styles.usageTableWrap}>
              <table className={styles.usageTable}>
                <thead>
                  <tr>
                    <th>{t('api_manager.keys.usage_window')}</th>
                    <th data-align="right">{t('api_manager.keys.usage_requests')}</th>
                    <th data-align="right">{t('api_manager.keys.usage_tokens_in')}</th>
                    <th data-align="right">{t('api_manager.keys.usage_tokens_out')}</th>
                    <th className={styles.usageBarCol} aria-hidden="true" />
                    <th data-align="right">{t('api_manager.keys.usage_price')}</th>
                  </tr>
                </thead>
                <tbody>
                  {buckets.map((bucket) => {
                    const tokens = bucket.tokens_in + bucket.tokens_out;
                    const share = totals.peakTokens > 0 ? (tokens / totals.peakTokens) * 100 : 0;
                    return (
                      <tr key={`${bucket.window_start}-${bucket.bucket}`}>
                        <td className={styles.usageWindow}>{formatBucketWindow(bucket)}</td>
                        <td data-align="right">
                          {fullNumber(bucket.requests_ok + bucket.requests_err)}
                          {bucket.requests_err > 0 && (
                            <span
                              className={styles.usageErrBadge}
                              title={t('api_manager.keys.usage_errors')}
                            >
                              {fullNumber(bucket.requests_err)}
                            </span>
                          )}
                        </td>
                        <td data-align="right" title={fullNumber(bucket.tokens_in)}>
                          {formatCompactNumber(bucket.tokens_in)}
                        </td>
                        <td data-align="right" title={fullNumber(bucket.tokens_out)}>
                          {formatCompactNumber(bucket.tokens_out)}
                        </td>
                        <td className={styles.usageBarCol}>
                          <div className={styles.usageBar}>
                            <span style={{ width: `${Math.max(share, tokens > 0 ? 2 : 0)}%` }} />
                          </div>
                        </td>
                        <td data-align="right" className={styles.usageMoney}>
                          {formatUsd(bucket.cost_usd)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

function UsageStat({
  label,
  value,
  tone,
  title,
  note,
}: {
  label: string;
  value: string;
  tone?: 'money';
  title?: string;
  note?: string;
}) {
  return (
    <div className={styles.usageStat} title={title}>
      <div className={styles.usageStatLabel}>{label}</div>
      <div className={styles.usageStatValue} data-tone={tone}>
        {value}
      </div>
      {note && <div className={styles.usageStatNote}>{note}</div>}
    </div>
  );
}

function ComboUsageList({
  apiKey,
  comboOptions,
  defaultLimits,
  onBoost,
  t,
  locale,
}: {
  apiKey: ApiManagerKey;
  comboOptions: string[];
  defaultLimits: Record<string, number>;
  onBoost: (row: ComboUsageRow) => void;
  t: Translate;
  locale: string;
}) {
  if (!apiKey.combo_tokens_today) return null;
  const allowed = limitCombos(apiKey.allowed_combos, comboOptions);
  const rows = comboUsageRows(
    allowed,
    apiKey.combo_daily_token_limits,
    defaultLimits,
    apiKey.combo_tokens_today,
    apiKey.combo_boosts
  );
  if (rows.length === 0) return null;
  const label = t('api_manager.keys.combo_tokens_today');

  return (
    <dl className={styles.comboUsage} aria-label={label} title={label}>
      {rows.map((row) => {
        const percent = row.limit === null ? null : (row.used / row.limit) * 100;
        const percentText = percent === null ? '' : formatPercent(percent);
        const canBoost =
          apiKey.combo_boosts &&
          (row.boost ||
            (row.baseLimit !== null &&
              allowed.includes(row.id) &&
              comboOptions.includes(row.id) &&
              apiKey.is_active &&
              !apiKey.is_banned &&
              !apiKey.revoked_at));
        return (
          <div
            key={row.id}
            className={styles.comboUsageItem}
            data-reached={(percent !== null && percent >= 100) || undefined}
          >
            <dt>
              <code>{row.id}</code>
            </dt>
            <dd>
              {t('api_manager.keys.combo_tokens_used_limit', {
                used: formatComboLimit(row.used, locale),
                limit:
                  row.limit === null
                    ? t('api_manager.keys.combo_daily_token_limit_placeholder')
                    : formatComboLimit(row.limit, locale),
              })}
            </dd>
            {percent !== null ? (
              <dd className={styles.comboUsageMeter}>
                <Meter
                  value={percent}
                  tone={percent >= 100 ? 'critical' : percent >= 80 ? 'warning' : 'good'}
                  ariaLabel={t('api_manager.keys.combo_tokens_percent', {
                    combo: row.id,
                    percent: percentText,
                  })}
                />
                <span aria-hidden="true">{percentText}</span>
              </dd>
            ) : null}
            {canBoost ? (
              <dd className={styles.comboUsageActions}>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={t('api_manager.keys.combo_boost_title', { combo: row.id })}
                  onClick={() => onBoost(row)}
                >
                  {row.boost
                    ? t('api_manager.keys.combo_boost_active', { percent: row.boost.percent })
                    : t('api_manager.keys.combo_boost_action')}
                </Button>
              </dd>
            ) : null}
          </div>
        );
      })}
    </dl>
  );
}

function keyStatusTone(key: ApiManagerKey): 'ok' | 'muted' | 'warn' | 'danger' {
  if (key.revoked_at) return 'danger';
  if (key.is_active && !key.is_banned) return 'ok';
  return 'muted';
}

function keyNeedsAttention(key: ApiManagerKey): boolean {
  return Boolean(key.revoked_at);
}

function keyStatusLabel(
  key: ApiManagerKey,
  t: (key: string, opts?: Record<string, unknown>) => string
): string {
  if (key.revoked_at) return t('api_manager.keys.revoked_status');
  if (key.is_active && !key.is_banned) return t('api_manager.keys.active');
  return t('api_manager.keys.inactive');
}

export function ApiManagerKeysPage() {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? i18n.language;
  const fetchConfig = useConfigStore((state) => state.fetchConfig);
  const showNotification = useNotificationStore((state) => state.showNotification);
  const showConfirmation = useNotificationStore((state) => state.showConfirmation);
  const revealRef = useRevealGroup<HTMLDivElement>();

  const [keys, setKeys] = useState<ApiManagerKey[]>([]);
  const [listFilter, setListFilter] = useState<KeyListStatusFilter>('all');
  const [search, setSearch] = useState('');
  const [combos, setCombos] = useState<ApiManagerCombo[]>([]);
  const comboOptions = useMemo(() => combos.map(({ id }) => id).filter(Boolean), [combos]);
  const defaultComboLimits = useMemo(
    () =>
      Object.fromEntries(combos.map(({ id, options }) => [id, options?.daily_token_limit ?? 0])),
    [combos]
  );
  const [boostTarget, setBoostTarget] = useState<{ key: ApiManagerKey; row: ComboUsageRow } | null>(
    null
  );
  const [boostSaving, setBoostSaving] = useState(false);
  const [routingBoard, setRoutingBoard] = useState<RoutingBoard | null>(null);
  const [routingCatalog, setRoutingCatalog] = useState<RoutingModelCatalog>(EMPTY_CATALOG);
  const catalogRef = useRef<RoutingModelCatalog>(EMPTY_CATALOG);
  const modelRequestRef = useRef(0);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState<KeyFormState>(emptyForm);
  const [revealedSecret, setRevealedSecret] = useState<string | null>(null);
  const [secretCopied, setSecretCopied] = useState(false);
  useEffect(() => setSecretCopied(false), [revealedSecret]);

  const [editKey, setEditKey] = useState<ApiManagerKey | null>(null);
  const [editForm, setEditForm] = useState<KeyFormState>(emptyForm);
  const [editSaving, setEditSaving] = useState(false);

  const [usageKey, setUsageKey] = useState<ApiManagerKey | null>(null);

  // Copies the full key again from the server instead of forcing a regenerate.
  const copyKeySecret = async (key: ApiManagerKey) => {
    try {
      const { secret } = await apiManagerKeysApi.secret(key.id);
      if (!(await copyToClipboard(secret))) throw new Error('clipboard');
      showNotification(t('api_manager.keys.secret_copied'), 'success');
    } catch (err) {
      showNotification(getErrorMessage(err, t('api_manager.keys.copy_key_failed')), 'error');
    }
  };

  const modelOptions = useMemo(() => {
    const seen = new Set<string>();
    for (const model of routingBoard ? collectModelOptions(routingBoard, routingCatalog) : []) {
      if (model) seen.add(model);
    }
    for (const key of keys) {
      for (const model of key.allowed_models ?? []) {
        if (model) seen.add(model);
      }
      for (const model of key.blocked_models ?? []) {
        if (model) seen.add(model);
      }
    }
    return Array.from(seen).sort((left, right) => left.localeCompare(right));
  }, [keys, routingBoard, routingCatalog]);

  const keyMetaItems = useMemo((): PageMetaItem[] => {
    const active = keys.filter((key) => keyStatusTone(key) === 'ok').length;
    const problem = keys.filter(keyNeedsAttention).length;
    const items: PageMetaItem[] = [
      { text: t('api_manager.keys.meta_total', { count: keys.length }) },
      {
        text: t('auth_files.meta_active', { count: active }),
        tone: active > 0 ? 'active' : 'muted',
      },
    ];
    if (problem > 0) {
      items.push({ text: t('auth_files.meta_problem', { count: problem }), tone: 'problem' });
    }
    return items;
  }, [keys, t]);

  const keyStats = useMemo((): StatItem[] => {
    const count = (tone: ReturnType<typeof keyStatusTone>) =>
      keys.filter((key) => keyStatusTone(key) === tone).length;
    const active = count('ok');
    const inactive = count('muted');
    const revoked = count('danger');
    const value = (n: number) => (loading && keys.length === 0 ? '—' : n);
    return [
      { label: t('api_manager.keys.stat_total'), value: value(keys.length) },
      {
        label: t('api_manager.keys.filter_active'),
        value: value(active),
        tone: active > 0 ? 'success' : 'muted',
      },
      { label: t('api_manager.keys.filter_inactive'), value: value(inactive), tone: 'muted' },
      {
        label: t('api_manager.keys.filter_revoked'),
        value: value(revoked),
        tone: revoked > 0 ? 'danger' : 'muted',
      },
    ];
  }, [keys, loading, t]);

  const visibleKeys = useMemo(
    () => filterApiManagerKeys(keys, listFilter, search),
    [keys, listFilter, search]
  );

  const setCreateField = useCallback(
    <K extends keyof KeyFormState>(key: K, value: KeyFormState[K]) => {
      setCreateForm((prev) => ({ ...prev, [key]: value }));
    },
    []
  );
  const setEditField = useCallback(
    <K extends keyof KeyFormState>(key: K, value: KeyFormState[K]) => {
      setEditForm((prev) => ({ ...prev, [key]: value }));
    },
    []
  );

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [data, comboList] = await Promise.all([
        apiManagerKeysApi.list(),
        apiManagerCombosApi.list().catch(() => null),
      ]);
      setKeys(data);
      if (comboList) setCombos(comboList);
    } catch (error) {
      showNotification(getErrorMessage(error, t('api_manager.keys.load_error')), 'error');
    } finally {
      setLoading(false);
    }
  }, [showNotification, t]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const requestId = ++modelRequestRef.current;
    let active = true;

    const loadModels = (board: RoutingBoard) => {
      const known = catalogRef.current;
      const channels = neededChannels(board).filter((channel) => !(channel in known.channels));
      const credentials = neededCredentialModels(board).filter(
        (name) => !(name in known.credentials)
      );
      if (channels.length === 0 && credentials.length === 0) return;

      const record = (kind: 'channels' | 'credentials', id: string, models: string[] | null) => {
        if (!active || requestId !== modelRequestRef.current) return;
        catalogRef.current = {
          ...catalogRef.current,
          [kind]: { ...catalogRef.current[kind], [id]: models },
        };
        setRoutingCatalog(catalogRef.current);
      };

      void routingApi.loadChannelModels(channels, (id, models) => record('channels', id, models));
      void routingApi.loadCredentialModels(credentials, (id, models) =>
        record('credentials', id, models)
      );
    };

    void (async () => {
      try {
        const [config, files] = await Promise.all([
          fetchConfig(true),
          routingApi.listCredentials(),
        ]);
        if (!active || requestId !== modelRequestRef.current) return;
        const board = buildRoutingBoard(config.raw ?? {}, files);
        setRoutingBoard(board);
        loadModels(board);
      } catch {
        if (!active || requestId !== modelRequestRef.current) return;
        setRoutingBoard(null);
      }
    })();

    return () => {
      active = false;
      modelRequestRef.current += 1;
    };
  }, [fetchConfig]);

  const closeCreate = () => {
    if (!submitting) setCreateOpen(false);
  };

  const handleCreate = async () => {
    if (!createForm.name.trim()) {
      showNotification(t('api_manager.keys.name_required'), 'error');
      return;
    }

    const body: CreateApiManagerKeyInput = {
      name: createForm.name.trim(),
      model_access_mode: createForm.model_access_mode,
      allowed_models: [],
      blocked_models: [],
      allowed_combos: [],
      catalog_scope: 'all',
      allowed_endpoints: [],
      scopes: createForm.scopes,
      usage_limit_enabled: false,
      ip_allowlist: [],
      access_schedule: emptyAccessSchedule(),
    };

    setSubmitting(true);
    try {
      const created = await apiManagerKeysApi.create(body);
      if (created.secret) setRevealedSecret(created.secret);
      setCreateForm(emptyForm());
      setCreateOpen(false);
      showNotification(t('api_manager.keys.created_toast'), 'success');
      await load();
    } catch (error) {
      showNotification(getErrorMessage(error, t('api_manager.keys.create_error')), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const openEdit = (key: ApiManagerKey) => {
    setEditKey(key);
    setEditForm(formFromKey(key, i18n.resolvedLanguage ?? i18n.language));
  };

  const handleEditSave = async () => {
    if (!editKey) return;
    if (!editForm.name.trim()) {
      showNotification(t('api_manager.keys.name_required'), 'error');
      return;
    }

    const comboLimits = comboLimitBody(editForm.combo_daily_token_limits);
    if (!comboLimits) {
      showNotification(t('api_manager.keys.combo_daily_token_limit_invalid'), 'error');
      return;
    }

    const body: UpdateApiManagerKeyInput = {
      name: editForm.name.trim(),
      model_access_mode: editForm.model_access_mode,
      allowed_models: editForm.allowed_models,
      blocked_models: editForm.blocked_models,
      allowed_combos: editForm.allowed_combos,
      ip_allowlist: editForm.ip_allowlist,
      scopes: editForm.scopes,
      catalog_scope: editForm.catalog_scope,
      allowed_endpoints: editForm.allowed_endpoints,
      usage_limit_enabled: editForm.usage_limit_enabled,
      max_requests_per_minute: nullNum(editForm.max_requests_per_minute),
      max_requests_per_day: nullNum(editForm.max_requests_per_day),
      daily_usage_limit_usd: nullNum(editForm.daily_usage_limit_usd),
      combo_daily_token_limits: comboLimits,
      weekly_usage_limit_usd: nullNum(editForm.weekly_usage_limit_usd),
      max_devices: nullNum(editForm.max_devices),
      is_active: editForm.is_active,
      is_banned: editForm.is_banned,
      expires_at: fromLocalDateTimeInputValue(editForm.expires_at),
      access_schedule: editForm.access_schedule,
    };

    setEditSaving(true);
    try {
      await apiManagerKeysApi.update(editKey.id, body);
      showNotification(t('api_manager.keys.updated_toast'), 'success');
      setEditKey(null);
      await load();
    } catch (error) {
      showNotification(getErrorMessage(error, t('api_manager.keys.update_error')), 'error');
    } finally {
      setEditSaving(false);
    }
  };

  const handleBoost = async (percent: number) => {
    if (!boostTarget || boostSaving) return;
    setBoostSaving(true);
    try {
      await apiManagerKeysApi.setComboBoost(boostTarget.key.id, boostTarget.row.id, percent);
      setBoostTarget(null);
      showNotification(t('api_manager.keys.combo_boost_saved'), 'success');
      await load();
    } catch (error) {
      showNotification(getErrorMessage(error, t('api_manager.keys.combo_boost_error')), 'error');
    } finally {
      setBoostSaving(false);
    }
  };

  const handleRevoke = (key: ApiManagerKey) => {
    showConfirmation({
      title: t('api_manager.keys.revoke'),
      message: t('api_manager.keys.revoke_confirm', { name: key.name }),
      variant: 'danger',
      confirmText: t('api_manager.keys.revoke'),
      onConfirm: async () => {
        try {
          await apiManagerKeysApi.revoke(key.id);
          showNotification(t('api_manager.keys.revoked'), 'success');
          await load();
        } catch (error) {
          showNotification(getErrorMessage(error, t('api_manager.keys.revoke_error')), 'error');
        }
      },
    });
  };

  const handleRegenerate = (key: ApiManagerKey) => {
    showConfirmation({
      title: t('api_manager.keys.regenerate'),
      message: t('api_manager.keys.regenerate_confirm', { name: key.name }),
      variant: 'primary',
      confirmText: t('api_manager.keys.regenerate'),
      onConfirm: async () => {
        try {
          const updated = await apiManagerKeysApi.regenerate(key.id);
          if (updated.secret) setRevealedSecret(updated.secret);
          showNotification(t('api_manager.keys.regenerated'), 'success');
          await load();
        } catch (error) {
          showNotification(getErrorMessage(error, t('api_manager.keys.regenerate_error')), 'error');
        }
      },
    });
  };

  return (
    <div className={styles.page} ref={revealRef}>
      <header className={styles.pageHeader}>
        <h1 className={styles.pageTitle} data-reveal>
          {t('api_manager.keys.title')}
        </h1>
        <p className={styles.pageDescription} data-reveal>
          {t('api_manager.keys.subtitle')}
        </p>
        {!loading || keys.length > 0 ? <PageMeta items={keyMetaItems} /> : null}
      </header>

      <StatStrip items={keyStats} />

      <PageSection
        title={t('api_manager.keys.list_title')}
        description={t('api_manager.keys.list_desc')}
        meta={loading ? undefined : `${visibleKeys.length} / ${keys.length}`}
      >
        <div className={styles.toolbar}>
          <div className={styles.search}>
            <Input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t('api_manager.keys.search_placeholder')}
              aria-label={t('api_manager.keys.search_label')}
              rightElement={<IconSearch size={16} />}
            />
          </div>

          <div className={styles.segmented} role="group" aria-label={t('api_manager.keys.status')}>
            {LIST_FILTERS.map((value) => {
              const active = listFilter === value;
              const attention = value === 'revoked';
              return (
                <button
                  key={value}
                  type="button"
                  className={`${styles.segment} ${active ? styles.segmentActive : ''} ${
                    attention ? styles.segmentProblem : ''
                  }`}
                  aria-pressed={active}
                  onClick={() => setListFilter(value)}
                >
                  {t(`api_manager.keys.filter_${value}`)}
                </button>
              );
            })}
          </div>

          <div className={styles.toolbarActions}>
            <Button variant="secondary" size="sm" onClick={() => void load()} loading={loading}>
              <IconRefreshCw size={16} />
              {t('api_manager.keys.refresh')}
            </Button>
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <IconPlus size={16} />
              {t('api_manager.keys.create')}
            </Button>
          </div>
        </div>

        {loading ? (
          <div className={styles.keyList}>
            {Array.from({ length: 3 }, (_, index) => (
              <div key={index} className={styles.skeletonRow}>
                <Skeleton height={52} />
              </div>
            ))}
          </div>
        ) : visibleKeys.length === 0 ? (
          <EmptyState title={t('api_manager.keys.empty')} />
        ) : (
          <div className={styles.keyList}>
            {visibleKeys.map((key) => (
              <article
                key={key.id}
                className={styles.keyRow}
                data-attention={keyNeedsAttention(key) || undefined}
              >
                <div className={styles.keyIcon} aria-hidden="true">
                  <IconKey size={18} />
                </div>
                <div className={styles.keyInfo}>
                  <div className={styles.keyName}>
                    <h2>{key.name}</h2>
                    <div className={styles.badgeRow}>
                      <span className={styles.statusChip} data-tone={keyStatusTone(key)}>
                        {keyStatusLabel(key, t)}
                      </span>
                      <span className={styles.modeChip}>
                        {t(`api_manager.keys.mode_${key.model_access_mode}`, {
                          defaultValue: key.model_access_mode,
                        })}
                      </span>
                    </div>
                  </div>
                  <div className={styles.maskedKeyRow}>
                    <code className={styles.maskedKey}>{key.masked}</code>
                    <button
                      type="button"
                      className={styles.maskedKeyCopy}
                      onClick={() => void copyKeySecret(key)}
                      title={t('api_manager.keys.copy_key')}
                      aria-label={t('api_manager.keys.copy_key')}
                    >
                      <IconCopy size={13} />
                    </button>
                  </div>
                  <div className={styles.keyMeta}>
                    <span>{t('api_manager.keys.created')}</span>
                    <span className={styles.metaDot} aria-hidden="true" />
                    <span>{key.created_at ? new Date(key.created_at).toLocaleString() : '—'}</span>
                  </div>
                  <ComboUsageList
                    apiKey={key}
                    comboOptions={comboOptions}
                    defaultLimits={defaultComboLimits}
                    onBoost={(row) => setBoostTarget({ key, row })}
                    t={t}
                    locale={locale}
                  />
                </div>
                <div className={styles.rowActions}>
                  <Button size="sm" variant="ghost" onClick={() => setUsageKey(key)}>
                    <IconEye size={14} />
                    {t('api_manager.keys.usage_action')}
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => openEdit(key)}>
                    <IconPencil size={14} />
                    {t('api_manager.keys.edit')}
                  </Button>
                  {/* A revoked key is final: regenerating or revoking it again does nothing useful. */}
                  {!key.revoked_at && (
                    <>
                      <Button size="sm" variant="ghost" onClick={() => handleRegenerate(key)}>
                        <IconRefreshCw size={14} />
                        {t('api_manager.keys.regenerate')}
                      </Button>
                      <Button size="sm" variant="danger" onClick={() => handleRevoke(key)}>
                        <IconX size={14} />
                        {t('api_manager.keys.revoke')}
                      </Button>
                    </>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </PageSection>

      <Sheet
        open={createOpen}
        onClose={closeCreate}
        closeDisabled={submitting}
        size="md"
        eyebrow={t('api_manager.keys.title')}
        title={t('api_manager.keys.create')}
        footer={
          <>
            <button
              type="button"
              className={`${form.footerBtn} ${form.footerBtnGhost}`}
              onClick={closeCreate}
              disabled={submitting}
            >
              {t('api_manager.keys.cancel')}
            </button>
            <button
              type="button"
              className={`${form.footerBtn} ${form.footerBtnPrimary}`}
              onClick={() => void handleCreate()}
              disabled={submitting}
            >
              {submitting ? <IconLoader2 size={14} /> : <IconPlus size={14} />}
              {t('api_manager.keys.create')}
            </button>
          </>
        }
      >
        <CreateKeyFields
          form={createForm}
          set={setCreateField}
          t={t}
          radioGroupName="create-model-access-mode"
        />
      </Sheet>

      <Sheet
        open={editKey !== null}
        onClose={() => setEditKey(null)}
        closeDisabled={editSaving}
        size="lg"
        eyebrow={t('api_manager.keys.title')}
        title={editKey ? t('api_manager.keys.edit_title', { name: editKey.name }) : undefined}
        footer={
          <>
            <button
              type="button"
              className={`${form.footerBtn} ${form.footerBtnGhost}`}
              onClick={() => setEditKey(null)}
              disabled={editSaving}
            >
              {t('api_manager.keys.cancel')}
            </button>
            <button
              type="button"
              className={`${form.footerBtn} ${form.footerBtnPrimary}`}
              onClick={() => void handleEditSave()}
              disabled={editSaving}
            >
              {editSaving ? <IconLoader2 size={14} /> : null}
              {t('api_manager.keys.save')}
            </button>
          </>
        }
      >
        {editKey && (
          <EditKeyFields
            form={editForm}
            set={setEditField}
            t={t}
            locale={i18n.resolvedLanguage ?? i18n.language}
            comboOptions={comboOptions}
            modelOptions={modelOptions}
            radioGroupName="edit-model-access-mode"
          />
        )}
      </Sheet>

      <Modal
        open={boostTarget !== null}
        onClose={() => setBoostTarget(null)}
        closeDisabled={boostSaving}
        title={t('api_manager.keys.combo_boost_title', { combo: boostTarget?.row.id ?? '' })}
        footer={
          boostTarget && (
            <div className={styles.comboBoostActions}>
              {boostTarget.row.boost && (
                <Button
                  variant="secondary"
                  disabled={boostSaving}
                  onClick={() => void handleBoost(0)}
                >
                  {t('api_manager.keys.combo_boost_clear')}
                </Button>
              )}
              {COMBO_BOOST_PERCENTS.map((percent) => (
                <Button
                  key={percent}
                  disabled={boostSaving || boostTarget.row.boost?.percent === percent}
                  onClick={() => void handleBoost(percent)}
                >
                  {t('api_manager.keys.combo_boost_choice', {
                    percent,
                    limit: formatComboLimit(
                      boostedComboLimit(boostTarget.row.baseLimit ?? 0, percent),
                      locale
                    ),
                  })}
                </Button>
              ))}
            </div>
          )
        }
      >
        {boostTarget && (
          <p>
            {t('api_manager.keys.combo_boost_hint', {
              keyName: boostTarget.key.name,
              limit: formatComboLimit(boostTarget.row.baseLimit ?? 0, locale),
            })}
          </p>
        )}
      </Modal>

      <Modal
        open={revealedSecret !== null}
        onClose={() => setRevealedSecret(null)}
        title={t('api_manager.keys.secret_once_title')}
        width={520}
        footer={
          <button
            type="button"
            className={`${form.footerBtn} ${form.footerBtnPrimary}`}
            onClick={() => setRevealedSecret(null)}
          >
            {t('api_manager.keys.dismiss')}
          </button>
        }
      >
        {revealedSecret && (
          <div className={styles.secretBody}>
            <div className={styles.secretWarning}>
              <IconAlertTriangle size={16} />
              <span>{t('api_manager.keys.secret_once_warning')}</span>
            </div>
            <div className={styles.secretField}>
              <code className={styles.secretCode}>{revealedSecret}</code>
              <button
                type="button"
                className={styles.secretCopy}
                data-copied={secretCopied || undefined}
                onClick={() => {
                  void navigator.clipboard?.writeText(revealedSecret);
                  setSecretCopied(true);
                  showNotification(t('api_manager.keys.secret_copied'), 'success');
                }}
              >
                {secretCopied ? <IconCheck size={14} /> : <IconCopy size={14} />}
                {t('api_manager.keys.copy')}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {usageKey && <UsageModal keyItem={usageKey} onClose={() => setUsageKey(null)} t={t} />}
    </div>
  );
}
