import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Select';
import { IconRefreshCw } from '@/components/ui/icons';
import { PageMeta, type PageMetaItem } from '@/components/common/PageMeta';
import { getTypeLabel } from '@/features/authFiles/constants';
import { credentialDisplayNames } from '@/features/authFiles/identity';
import { authFilesApi } from '@/services/api/authFiles';
import { useRevealGroup } from '@/hooks/motion';
import { apiManagerKeysApi, type ApiManagerKey } from '@/services/api/apiManagerKeys';
import {
  usageAnalyticsApi,
  type UsageAnalytics,
  type UsageAnalyticsRow,
} from '@/services/api/usageAnalytics';
import { getErrorMessage } from '@/utils/helpers';
import {
  ActivityHeatmap,
  BarList,
  DonutChart,
  KeyHourHeatmap,
  StackedAreaChart,
  TrendChart,
  type AreaSeries,
  type KeyHourRow,
} from './charts';
import { RANGES, compactNumber, dateKeysBetween, dayKeys, formatUsd, parseDateKey } from './format';
import styles from './AnalyticsPage.module.scss';

const TOP_SERIES = 5;
const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;

function totalTokens(row: { tokens_in: number; tokens_out: number }) {
  return row.tokens_in + row.tokens_out;
}

type SortKey = 'requests' | 'tokens' | 'cost' | 'latency';

interface TableColumn {
  label: string;
  render: (row: UsageAnalyticsRow) => string;
}

function UsageTable({
  title,
  rows,
  nameLabel,
  name,
  extra,
  totalForShare,
  t,
}: {
  title: string;
  rows: UsageAnalyticsRow[];
  nameLabel: string;
  name: (row: UsageAnalyticsRow) => string;
  extra?: TableColumn;
  totalForShare: number;
  t: (key: string) => string;
}) {
  const [sort, setSort] = useState<SortKey>('tokens');
  const sorted = useMemo(() => {
    const value = (r: UsageAnalyticsRow) =>
      sort === 'requests'
        ? r.requests
        : sort === 'cost'
          ? r.cost_usd
          : sort === 'latency'
            ? r.avg_latency_ms
            : totalTokens(r);
    return [...rows].sort((a, b) => value(b) - value(a));
  }, [rows, sort]);

  const header = (key: SortKey, label: string) => (
    <th scope="col">
      <button
        type="button"
        className={styles.sortBtn}
        data-active={sort === key || undefined}
        onClick={() => setSort(key)}
      >
        {label}
        {sort === key ? ' ↓' : ''}
      </button>
    </th>
  );

  return (
    <section className={styles.card}>
      <header className={styles.cardHead}>
        <h2 className={styles.cardTitle}>{title}</h2>
        <span className={styles.cardMeta}>{rows.length}</span>
      </header>
      {rows.length === 0 ? (
        <p className={styles.empty}>{t('analytics.no_data')}</p>
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">{nameLabel}</th>
                {extra && <th scope="col">{extra.label}</th>}
                {header('requests', t('analytics.col_requests'))}
                <th scope="col">{t('analytics.col_success')}</th>
                <th scope="col">{t('analytics.input')}</th>
                <th scope="col">{t('analytics.output')}</th>
                {header('tokens', t('analytics.col_total'))}
                {header('cost', t('analytics.cost'))}
                {header('latency', t('analytics.col_latency'))}
                <th scope="col">{t('analytics.col_share')}</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((row, i) => {
                const share = totalForShare > 0 ? (totalTokens(row) / totalForShare) * 100 : 0;
                return (
                  <tr key={`${name(row)}:${extra?.render(row) ?? ''}:${i}`}>
                    <th scope="row" className={styles.nameCell} title={name(row)}>
                      {name(row)}
                    </th>
                    {extra && <td className={styles.mutedCell}>{extra.render(row)}</td>}
                    <td>{row.requests.toLocaleString()}</td>
                    <td>
                      {row.requests > 0
                        ? `${((row.success / row.requests) * 100).toFixed(1)}%`
                        : '—'}
                    </td>
                    <td>{compactNumber(row.tokens_in)}</td>
                    <td>{compactNumber(row.tokens_out)}</td>
                    <td>{compactNumber(totalTokens(row))}</td>
                    <td>{formatUsd(row.cost_usd)}</td>
                    <td>{row.avg_latency_ms > 0 ? `${Math.round(row.avg_latency_ms)} ms` : '—'}</td>
                    <td>
                      <span className={styles.share}>
                        <span className={styles.shareTrack}>
                          <span className={styles.shareFill} style={{ width: `${share}%` }} />
                        </span>
                        {share.toFixed(1)}%
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function StatCard({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className={styles.stat}>
      <span className={styles.statLabel}>{label}</span>
      <strong className={styles.statValue}>{value}</strong>
      {sub && <span className={styles.statSub}>{sub}</span>}
    </div>
  );
}

/**
 * Groups hourly rows per API key, busiest key first. Only rows whose date is in `dates` count;
 * `divisor` turns the sum into a per-day average.
 */
function keyHourRows(
  rows: UsageAnalyticsRow[],
  keyName: (id?: string) => string,
  dates: Set<string>,
  divisor = 1
): KeyHourRow[] {
  const byKey = new Map<string, KeyHourRow>();
  for (const r of rows) {
    if (r.hour === undefined || r.hour < 0 || r.hour > 23 || !dates.has(r.date ?? '')) continue;
    const id = r.api_key_id ?? '';
    let row = byKey.get(id);
    if (!row) {
      row = { name: keyName(r.api_key_id), hours: new Array(24).fill(0), total: 0 };
      byKey.set(id, row);
    }
    row.hours[r.hour] += r.requests / divisor;
    row.total += r.requests / divisor;
  }
  return [...byKey.values()].sort((a, b) => b.total - a.total);
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className={styles.mini}>
      <span>{label}</span>
      <b title={value}>{value}</b>
    </div>
  );
}

export function AnalyticsPage() {
  const { t } = useTranslation();
  const revealRef = useRevealGroup<HTMLDivElement>();
  const [fromDay, setFromDay] = useState(() => dayKeys(7)[0]);
  const [toDay, setToDay] = useState(() => dayKeys(1)[0]);
  const [keyFilter, setKeyFilter] = useState('');
  const [keys, setKeys] = useState<ApiManagerKey[]>([]);
  const [accountNames, setAccountNames] = useState<Map<string, string>>(() => new Map());
  const [data, setData] = useState<UsageAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [keyHourAvg, setKeyHourAvg] = useState(true);

  const labels = useMemo(() => dateKeysBetween(fromDay, toDay), [fromDay, toDay]);
  // Usage events are kept for 30 days, so older dates cannot be picked.
  const retentionDays = useMemo(() => dayKeys(30), []);
  const setPreset = (days: number) => {
    const keys = dayKeys(days);
    setFromDay(keys[0]);
    setToDay(keys[keys.length - 1]);
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const now = new Date();
    const from = parseDateKey(fromDay);
    const endOfTo = parseDateKey(toDay);
    endOfTo.setDate(endOfTo.getDate() + 1);
    try {
      const res = await usageAnalyticsApi.get({
        from: from.toISOString(),
        to: new Date(Math.min(endOfTo.getTime() - 1, now.getTime())).toISOString(),
        api_key_ids: keyFilter || undefined,
        tz_offset: -now.getTimezoneOffset(),
      });
      setData(res);
    } catch (err) {
      setError(getErrorMessage(err, t('analytics.load_error')));
    } finally {
      setLoading(false);
    }
  }, [fromDay, toDay, keyFilter, t]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    apiManagerKeysApi
      .list()
      .then(setKeys)
      .catch(() => setKeys([]));
    authFilesApi
      .list()
      .then((res) => setAccountNames(credentialDisplayNames(res.files ?? [])))
      .catch(() => setAccountNames(new Map()));
  }, []);

  const keyName = useCallback(
    (id?: string) => {
      if (!id) return t('analytics.no_key');
      return keys.find((k) => k.id === id)?.name ?? id;
    },
    [keys, t]
  );
  const providerName = useCallback(
    (p?: string) => (p ? getTypeLabel(t, p) : t('analytics.unknown')),
    [t]
  );

  const view = useMemo(() => {
    if (!data) return null;
    const s = data.summary;
    const dailyMap = new Map(data.daily.map((d) => [d.date ?? '', d]));
    const trend = labels.map((label) => {
      const d = dailyMap.get(label);
      return {
        label,
        input: d?.tokens_in ?? 0,
        output: d?.tokens_out ?? 0,
        cost: d?.cost_usd ?? 0,
        requests: d?.requests ?? 0,
      };
    });

    const modelTotals = new Map<string, number>();
    data.daily_by_model.forEach((r) =>
      modelTotals.set(r.model || '?', (modelTotals.get(r.model || '?') ?? 0) + totalTokens(r))
    );
    const topModels = [...modelTotals.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, TOP_SERIES)
      .map(([m]) => m);
    const other = t('analytics.other');
    const seriesNames = modelTotals.size > TOP_SERIES ? [...topModels, other] : topModels;
    const series: AreaSeries[] = seriesNames.map((name) => ({
      name,
      values: labels.map(() => 0),
    }));
    data.daily_by_model.forEach((r) => {
      const di = labels.indexOf(r.date ?? '');
      if (di < 0) return;
      const name = topModels.includes(r.model || '?') ? r.model || '?' : other;
      const target = series.find((x) => x.name === name);
      if (target) target.values[di] += totalTokens(r);
    });

    const weekday = WEEKDAYS.map(() => 0);
    data.daily.forEach((d) => {
      if (!d.date) return;
      const wd = new Date(`${d.date}T00:00:00Z`).getUTCDay();
      weekday[(wd + 6) % 7] += totalTokens(d);
    });
    const busiest = weekday.indexOf(Math.max(...weekday));

    const byTokens = (rows: UsageAnalyticsRow[]) =>
      [...rows].sort((a, b) => totalTokens(b) - totalTokens(a));
    const topModel = byTokens(data.by_model)[0];
    const topProvider = byTokens(data.by_provider)[0];

    const costItems = (rows: UsageAnalyticsRow[], label: (r: UsageAnalyticsRow) => string) => {
      const sorted = [...rows].sort((a, b) => b.cost_usd - a.cost_usd);
      const head = sorted.slice(0, TOP_SERIES).map((r) => ({ label: label(r), value: r.cost_usd }));
      const rest = sorted.slice(TOP_SERIES).reduce((sum, r) => sum + r.cost_usd, 0);
      return rest > 0 ? [...head, { label: other, value: rest }] : head;
    };

    return {
      s,
      total: totalTokens(s),
      trend,
      labels,
      series,
      weekday,
      busiest: weekday[busiest] > 0 ? busiest : -1,
      topModel,
      topProvider,
      heat: trend.map((p) => ({ date: p.label, value: p.input + p.output })),
      providerCost: costItems(data.by_provider, (r) => providerName(r.provider)),
      keyCost: costItems(data.by_api_key, (r) => keyName(r.api_key_id)),
    };
  }, [data, labels, keyName, providerName, t]);

  const keyHours = useMemo(
    () =>
      keyHourRows(
        data?.hourly_by_api_key ?? [],
        keyName,
        new Set(labels),
        keyHourAvg ? Math.max(1, labels.length) : 1
      ),
    [data, labels, keyHourAvg, keyName]
  );

  const metaItems: PageMetaItem[] = view
    ? [
        {
          text: t('analytics.meta_requests', { count: view.s.requests }),
          tone: 'total',
        },
        {
          text: t('analytics.meta_retention', { days: data?.retention ?? 30 }),
          tone: 'muted',
        },
      ]
    : [];

  const keyOptions = [
    { value: '', label: t('analytics.all_keys') },
    ...keys.map((k) => ({ value: k.id, label: k.name })),
  ];

  return (
    <div className={styles.page} ref={revealRef}>
      <header className={styles.pageHeader}>
        <div>
          <h1 className={styles.pageTitle} data-reveal>
            {t('analytics.title')}
          </h1>
          <p className={styles.pageDescription} data-reveal>
            {t('analytics.description')}
          </p>
          {view && <PageMeta items={metaItems} />}
        </div>
        <div className={styles.controls}>
          <div className={styles.segmented} role="group" aria-label={t('analytics.range')}>
            {RANGES.map((r) => {
              const keys = dayKeys(r.days);
              const active = fromDay === keys[0] && toDay === keys[keys.length - 1];
              return (
                <button
                  key={r.id}
                  type="button"
                  className={styles.segment}
                  data-active={active || undefined}
                  onClick={() => setPreset(r.days)}
                >
                  {t(`analytics.range_${r.id}`)}
                </button>
              );
            })}
          </div>
          <div className={styles.dateRange}>
            <input
              type="date"
              className={styles.dateInput}
              value={fromDay}
              min={retentionDays[0]}
              max={toDay}
              onChange={(e) => e.target.value && setFromDay(e.target.value)}
              aria-label={t('analytics.date_from')}
            />
            <span aria-hidden="true">→</span>
            <input
              type="date"
              className={styles.dateInput}
              value={toDay}
              min={fromDay}
              max={retentionDays[retentionDays.length - 1]}
              onChange={(e) => e.target.value && setToDay(e.target.value)}
              aria-label={t('analytics.date_to')}
            />
          </div>
          <div className={styles.keySelect}>
            <Select
              value={keyFilter}
              options={keyOptions}
              onChange={setKeyFilter}
              ariaLabel={t('analytics.filter_key')}
            />
          </div>
          <Button size="sm" variant="secondary" onClick={() => void load()} loading={loading}>
            <IconRefreshCw size={14} />
            {t('analytics.refresh')}
          </Button>
        </div>
      </header>

      {error && <div className={styles.error}>{error}</div>}

      {!view && loading && <div className={styles.loading}>{t('analytics.loading')}</div>}

      {view && (
        <div className={styles.body} data-loading={loading || undefined}>
          <div className={styles.statGrid}>
            <StatCard
              label={t('analytics.total_tokens')}
              value={compactNumber(view.total)}
              sub={t('analytics.requests_sub', { count: view.s.requests })}
            />
            <StatCard label={t('analytics.input')} value={compactNumber(view.s.tokens_in)} />
            <StatCard label={t('analytics.output')} value={compactNumber(view.s.tokens_out)} />
            <StatCard
              label={t('analytics.cost')}
              value={formatUsd(view.s.cost_usd)}
              sub={t('analytics.estimated')}
            />
          </div>

          <div className={styles.miniGrid}>
            <section className={styles.miniGroup}>
              <h3>{t('analytics.group_infra')}</h3>
              <MiniStat label={t('analytics.accounts')} value={String(view.s.unique_accounts)} />
              <MiniStat label={t('analytics.providers')} value={String(view.s.unique_providers)} />
              <MiniStat label={t('analytics.api_keys')} value={String(view.s.unique_api_keys)} />
              <MiniStat label={t('analytics.models')} value={String(view.s.unique_models)} />
            </section>
            <section className={styles.miniGroup}>
              <h3>{t('analytics.group_perf')}</h3>
              <MiniStat
                label={t('analytics.avg_tokens')}
                value={view.s.requests ? compactNumber(view.total / view.s.requests) : '—'}
              />
              <MiniStat
                label={t('analytics.cost_per_request')}
                value={view.s.requests ? formatUsd(view.s.cost_usd / view.s.requests) : '—'}
              />
              <MiniStat
                label={t('analytics.success_rate')}
                value={
                  view.s.requests
                    ? `${((view.s.success / view.s.requests) * 100).toFixed(1)}%`
                    : '—'
                }
              />
              <MiniStat
                label={t('analytics.avg_latency')}
                value={view.s.avg_latency_ms ? `${Math.round(view.s.avg_latency_ms)} ms` : '—'}
              />
            </section>
            <section className={styles.miniGroup}>
              <h3>{t('analytics.group_highlights')}</h3>
              <MiniStat label={t('analytics.top_model')} value={view.topModel?.model || '—'} />
              <MiniStat
                label={t('analytics.top_provider')}
                value={view.topProvider ? providerName(view.topProvider.provider) : '—'}
              />
              <MiniStat
                label={t('analytics.busiest_day')}
                value={view.busiest >= 0 ? t(`analytics.weekday_${WEEKDAYS[view.busiest]}`) : '—'}
              />
              <MiniStat
                label={t('analytics.retry_rate')}
                value={
                  view.s.client_requests
                    ? `${((view.s.retried_requests / view.s.client_requests) * 100).toFixed(1)}%`
                    : '—'
                }
              />
            </section>
          </div>

          <div className={styles.split}>
            <section className={styles.card}>
              <header className={styles.cardHead}>
                <h2 className={styles.cardTitle}>{t('analytics.activity')}</h2>
              </header>
              <ActivityHeatmap days={view.heat} format={compactNumber} />
            </section>
            <section className={styles.card}>
              <header className={styles.cardHead}>
                <h2 className={styles.cardTitle}>{t('analytics.weekly_pattern')}</h2>
              </header>
              <BarList
                items={WEEKDAYS.map((d, i) => ({
                  label: t(`analytics.weekday_${d}`),
                  value: view.weekday[i],
                }))}
                format={compactNumber}
              />
            </section>
          </div>

          <section className={styles.card}>
            <header className={styles.cardHead}>
              <div>
                <h2 className={styles.cardTitle}>{t('analytics.key_hours')}</h2>
                <span className={styles.cardMeta}>
                  {t(
                    keyHourAvg ? 'analytics.key_hours_hint_avg' : 'analytics.key_hours_hint_total'
                  )}
                </span>
              </div>
              <div className={styles.controls}>
                <div
                  className={styles.segmented}
                  role="group"
                  aria-label={t('analytics.key_hours')}
                >
                  {([true, false] as const).map((avg) => (
                    <button
                      key={String(avg)}
                      type="button"
                      className={styles.segment}
                      data-active={keyHourAvg === avg || undefined}
                      onClick={() => setKeyHourAvg(avg)}
                    >
                      {t(avg ? 'analytics.key_hours_avg' : 'analytics.key_hours_total')}
                    </button>
                  ))}
                </div>
              </div>
            </header>
            {keyHours.length === 0 ? (
              <p className={styles.empty}>{t('analytics.no_data')}</p>
            ) : (
              <KeyHourHeatmap
                rows={keyHours}
                format={(v) => t('analytics.requests_sub', { count: Math.round(v * 10) / 10 })}
                peakLabel={t('analytics.key_hours_peak')}
              />
            )}
          </section>

          <div className={styles.splitWide}>
            <section className={styles.card}>
              <header className={styles.cardHead}>
                <h2 className={styles.cardTitle}>{t('analytics.daily_trend')}</h2>
              </header>
              <TrendChart
                points={view.trend}
                labels={{
                  input: t('analytics.input'),
                  output: t('analytics.output'),
                  cost: t('analytics.cost'),
                  requests: t('analytics.col_requests'),
                }}
              />
            </section>
            <section className={styles.card}>
              <header className={styles.cardHead}>
                <h2 className={styles.cardTitle}>{t('analytics.cost_by_provider')}</h2>
              </header>
              <DonutChart
                items={view.providerCost}
                format={formatUsd}
                centerLabel={t('analytics.cost')}
              />
            </section>
          </div>

          <div className={styles.splitWide}>
            <section className={styles.card}>
              <header className={styles.cardHead}>
                <h2 className={styles.cardTitle}>{t('analytics.model_over_time')}</h2>
              </header>
              {view.series.length === 0 ? (
                <p className={styles.empty}>{t('analytics.no_data')}</p>
              ) : (
                <StackedAreaChart labels={view.labels} series={view.series} />
              )}
            </section>
            <section className={styles.card}>
              <header className={styles.cardHead}>
                <h2 className={styles.cardTitle}>{t('analytics.cost_by_key')}</h2>
              </header>
              <DonutChart
                items={view.keyCost}
                format={formatUsd}
                centerLabel={t('analytics.cost')}
              />
            </section>
          </div>

          <UsageTable
            title={t('analytics.by_provider')}
            rows={data?.by_provider ?? []}
            nameLabel={t('analytics.provider')}
            name={(r) => providerName(r.provider)}
            totalForShare={view.total}
            t={t}
          />
          <UsageTable
            title={t('analytics.by_model')}
            rows={data?.by_model ?? []}
            nameLabel={t('analytics.model')}
            name={(r) => r.model || t('analytics.unknown')}
            extra={{ label: t('analytics.provider'), render: (r) => providerName(r.provider) }}
            totalForShare={view.total}
            t={t}
          />
          <UsageTable
            title={t('analytics.by_api_key')}
            rows={data?.by_api_key ?? []}
            nameLabel={t('analytics.api_key')}
            name={(r) => keyName(r.api_key_id)}
            totalForShare={view.total}
            t={t}
          />
          <UsageTable
            title={t('analytics.by_account')}
            rows={data?.by_account ?? []}
            nameLabel={t('analytics.account')}
            name={(r) =>
              (r.auth_id && accountNames.get(r.auth_id)) || r.auth_id || t('analytics.unknown')
            }
            extra={{ label: t('analytics.provider'), render: (r) => providerName(r.provider) }}
            totalForShare={view.total}
            t={t}
          />
        </div>
      )}
    </div>
  );
}
