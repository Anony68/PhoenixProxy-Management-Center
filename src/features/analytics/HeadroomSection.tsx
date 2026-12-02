import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { headroomStatsApi, type HeadroomStatsResponse } from '@/services/api/usageAnalytics';
import { getErrorMessage } from '@/utils/helpers';
import { BarList, StackedAreaChart } from './charts';
import { compactNumber } from './format';
import styles from './AnalyticsPage.module.scss';

const pct = (v: number) => `${v.toFixed(1)}%`;

/** Headroom compression stats for a day range; says so when the server has no headroom-log. */
export function HeadroomSection({
  days,
  labels,
  reloadKey,
}: {
  days: number;
  labels: string[];
  reloadKey: number;
}) {
  const { t } = useTranslation();
  const [data, setData] = useState<HeadroomStatsResponse | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const now = new Date();
    const from = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1));
    headroomStatsApi
      .get({ from: from.toISOString(), to: now.toISOString(), tz_offset: -now.getTimezoneOffset() })
      .then((res) => {
        setData(res);
        setError('');
      })
      .catch((err) => setError(getErrorMessage(err, t('analytics.headroom.load_error'))));
  }, [days, reloadKey, t]);

  if (error) return <div className={styles.error}>{error}</div>;
  if (!data) return <div className={styles.loading}>{t('analytics.loading')}</div>;
  if (!data.enabled)
    return <p className={styles.empty}>{t('analytics.headroom.not_configured')}</p>;

  const s = data.summary;
  const daily = new Map(data.daily.map((d) => [d.date ?? '', d]));
  const series = [
    {
      name: t('analytics.headroom.sent'),
      values: labels.map((l) => daily.get(l)?.tokens_after ?? 0),
    },
    {
      name: t('analytics.headroom.saved'),
      values: labels.map((l) => daily.get(l)?.tokens_saved ?? 0),
    },
  ];
  const transforms = Object.entries(data.transforms)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([label, value]) => ({ label, value }));

  return (
    <>
      <div className={styles.statGrid}>
        <div className={styles.stat}>
          <span className={styles.statLabel}>{t('analytics.headroom.saved')}</span>
          <strong className={styles.statValue}>{compactNumber(s.tokens_saved)}</strong>
          <span className={styles.statSub}>{pct(s.savings_pct)}</span>
        </div>
        <div className={styles.stat}>
          <span className={styles.statLabel}>{t('analytics.headroom.before')}</span>
          <strong className={styles.statValue}>{compactNumber(s.tokens_before)}</strong>
          <span className={styles.statSub}>
            {t('analytics.headroom.after_sub', { value: compactNumber(s.tokens_after) })}
          </span>
        </div>
        <div className={styles.stat}>
          <span className={styles.statLabel}>{t('analytics.headroom.compressed')}</span>
          <strong className={styles.statValue}>
            {s.compressed_requests}/{s.requests}
          </strong>
          <span className={styles.statSub}>
            {t('analytics.headroom.passthrough_sub', { count: data.passthrough_requests })}
          </span>
        </div>
        <div className={styles.stat}>
          <span className={styles.statLabel}>{t('analytics.headroom.overhead')}</span>
          <strong className={styles.statValue}>{Math.round(s.avg_optimize_ms)} ms</strong>
          <span className={styles.statSub}>{t('analytics.headroom.overhead_sub')}</span>
        </div>
      </div>
      <div className={styles.splitWide}>
        <section className={styles.card}>
          <header className={styles.cardHead}>
            <h2 className={styles.cardTitle}>{t('analytics.headroom.daily')}</h2>
          </header>
          {s.requests === 0 ? (
            <p className={styles.empty}>{t('analytics.no_data')}</p>
          ) : (
            <StackedAreaChart labels={labels} series={series} />
          )}
        </section>
        <section className={styles.card}>
          <header className={styles.cardHead}>
            <h2 className={styles.cardTitle}>{t('analytics.headroom.transforms')}</h2>
          </header>
          {transforms.length === 0 ? (
            <p className={styles.empty}>{t('analytics.no_data')}</p>
          ) : (
            <BarList items={transforms} format={(v) => String(v)} />
          )}
        </section>
      </div>
      <section className={styles.card}>
        <header className={styles.cardHead}>
          <h2 className={styles.cardTitle}>{t('analytics.headroom.by_model')}</h2>
          <span className={styles.cardMeta}>{data.by_model.length}</span>
        </header>
        {data.by_model.length === 0 ? (
          <p className={styles.empty}>{t('analytics.no_data')}</p>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">{t('analytics.model')}</th>
                  <th scope="col">{t('analytics.col_requests')}</th>
                  <th scope="col">{t('analytics.headroom.compressed')}</th>
                  <th scope="col">{t('analytics.headroom.before')}</th>
                  <th scope="col">{t('analytics.headroom.sent')}</th>
                  <th scope="col">{t('analytics.headroom.saved')}</th>
                </tr>
              </thead>
              <tbody>
                {data.by_model.map((r) => (
                  <tr key={r.model}>
                    <th scope="row" className={styles.nameCell} title={r.model}>
                      {r.model}
                    </th>
                    <td>{r.requests}</td>
                    <td>{r.compressed_requests}</td>
                    <td>{compactNumber(r.tokens_before)}</td>
                    <td>{compactNumber(r.tokens_after)}</td>
                    <td>
                      {compactNumber(r.tokens_saved)} ({pct(r.savings_pct)})
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
