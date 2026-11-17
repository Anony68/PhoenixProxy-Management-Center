import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Select';
import { IconRefreshCw } from '@/components/ui/icons';
import { PageMeta, type PageMetaItem } from '@/components/common/PageMeta';
import { getTypeLabel } from '@/features/authFiles/constants';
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
  StackedAreaChart,
  TrendChart,
  type AreaSeries,
} from './charts';
import { compactNumber, formatUsd } from './format';
import styles from './AnalyticsPage.module.scss';

const RANGES = [
  { id: '1d', days: 1 },
  { id: '7d', days: 7 },
  { id: '14d', days: 14 },
  { id: '30d', days: 30 },
] as const;
type RangeId = (typeof RANGES)[number]['id'];

const TOP_SERIES = 5;
const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;

function totalTokens(row: { tokens_in: number; tokens_out: number }) {
  return row.tokens_in + row.tokens_out;
}

/** Local calendar days covering the range, oldest first, as YYYY-MM-DD. */
function dayKeys(days: number): string[] {
  const out: string[] = [];
  const now = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    out.push(`${d.getFullYear()}-${m}-${day}`);
  }
  return out;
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
  const [range, setRange] = useState<RangeId>('7d');
  const [keyFilter, setKeyFilter] = useState('');
  const [keys, setKeys] = useState<ApiManagerKey[]>([]);
  const [data, setData] = useState<UsageAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const days = RANGES.find((r) => r.id === range)?.days ?? 7;

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const now = new Date();
    const from = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1));
    try {
      const res = await usageAnalyticsApi.get({
        from: from.toISOString(),
        to: now.toISOString(),
        api_key_ids: keyFilter || undefined,
        tz_offset: -now.getTimezoneOffset(),
      });
      setData(res);
    } catch (err) {
      setError(getErrorMessage(err, t('analytics.load_error')));
    } finally {
      setLoading(false);
    }
  }, [days, keyFilter, t]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    apiManagerKeysApi
      .list()
      .then(setKeys)
      .catch(() => setKeys([]));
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
    const labels = dayKeys(days);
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
  }, [data, days, keyName, providerName, t]);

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
            {RANGES.map((r) => (
              <button
                key={r.id}
                type="button"
                className={styles.segment}
                data-active={range === r.id || undefined}
                onClick={() => setRange(r.id)}
              >
                {t(`analytics.range_${r.id}`)}
              </button>
            ))}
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
            name={(r) => r.auth_id || t('analytics.unknown')}
            extra={{ label: t('analytics.provider'), render: (r) => providerName(r.provider) }}
            totalForShare={view.total}
            t={t}
          />
        </div>
      )}
    </div>
  );
}
