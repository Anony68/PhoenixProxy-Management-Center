import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNow } from '@/hooks/useNow';
import {
  quotaHistoryApi,
  quotaLatestApi,
  type QuotaLatest,
  type QuotaSnapshot,
} from '@/services/api/quotaHistory';
import { getQuotaCacheKey } from '@/utils/quota/identity';
import type { QuotaFileEntry } from '../logic';
import type { QuotaCardState } from '../providers';
import { buildTimelineLane } from '../quotaTimelineModel';
import styles from './QuotaHistoryPanel.module.scss';

const HISTORY_DAYS = 7;
// Long enough that weekly and monthly windows still report a limit.
const MAX_PERIOD_HOURS = 24 * 31;

interface QuotaHistoryPanelProps {
  entries: QuotaFileEntry[];
  quotaFor: (entry: QuotaFileEntry) => QuotaCardState | undefined;
}

/** Remaining-percent line on a fixed 0..100 scale over the history window. */
function HistoryLine({
  points,
  fromMs,
  toMs,
}: {
  points: QuotaSnapshot[];
  fromMs: number;
  toMs: number;
}) {
  const span = Math.max(1, toMs - fromMs);
  const coords = points.map((p) => ({
    x: (((p.ts_ms ?? toMs) - fromMs) / span) * 100,
    y: 100 - p.remaining,
  }));
  // Extend the last reading to "now" so a flat, unchanged quota still draws a line.
  const last = coords[coords.length - 1];
  if (last && last.x < 100) coords.push({ x: 100, y: last.y });
  const d = coords
    .map(
      (c, i) =>
        `${i === 0 ? 'M' : 'H'}${c.x.toFixed(2)}${i === 0 ? `,${c.y.toFixed(2)}` : ` V${c.y.toFixed(2)}`}`
    )
    .join(' ');
  const tone = (last?.y ?? 0) > 80 ? 'low' : (last?.y ?? 0) > 50 ? 'mid' : 'ok';
  return (
    <svg
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      className={styles.line}
      data-tone={tone}
      aria-hidden="true"
    >
      <line
        x1="0"
        x2="100"
        y1="50"
        y2="50"
        className={styles.grid}
        vectorEffect="non-scaling-stroke"
      />
      <path d={d} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/**
 * Persists the quota readings shown on the page and charts the stored history.
 * Readings are posted after each successful fetch; the server skips unchanged ones.
 */
export function QuotaHistoryPanel({ entries, quotaFor }: QuotaHistoryPanelProps) {
  const { t } = useTranslation();
  const [history, setHistory] = useState<QuotaSnapshot[]>([]);
  const [reloadTick, setReloadTick] = useState(0);
  const postedRef = useRef(new Map<string, string>());
  const now = useNow();
  const [latest, setLatest] = useState<QuotaLatest | null>(null);
  const [polling, setPolling] = useState(false);

  useEffect(() => {
    quotaLatestApi
      .get()
      .then(setLatest)
      .catch(() => setLatest(null));
  }, [reloadTick]);

  const serverProviders = useMemo(() => new Set(latest?.providers ?? []), [latest]);

  const pollNow = async () => {
    setPolling(true);
    try {
      setLatest(await quotaLatestApi.refresh());
      setReloadTick((n) => n + 1);
    } catch {
      // A 409 means a round is already running; its results land on the next reload.
    } finally {
      setPolling(false);
    }
  };

  const current = useMemo(() => {
    const snaps: QuotaSnapshot[] = [];
    entries.forEach((entry) => {
      // The server polls these providers itself with English labels; posting the
      // browser's translated labels would split one limit into two series.
      if (serverProviders.has(entry.type)) return;
      const quota = quotaFor(entry);
      if (quota?.status !== 'success') return;
      const name = getQuotaCacheKey(entry.file);
      const lane = buildTimelineLane({
        name,
        displayName: entry.file.name,
        provider: entry.type,
        quota,
        maxPeriodHours: MAX_PERIOD_HOURS,
      });
      lane.limits.forEach((limit) =>
        snaps.push({
          auth_name: name,
          provider: entry.type,
          label: limit.label,
          remaining: limit.remaining,
        })
      );
    });
    return snaps;
  }, [entries, quotaFor, serverProviders]);

  useEffect(() => {
    const fresh = current.filter((s) => {
      const key = `${s.auth_name}\u0000${s.label}`;
      const value = s.remaining.toFixed(1);
      if (postedRef.current.get(key) === value) return false;
      postedRef.current.set(key, value);
      return true;
    });
    if (fresh.length === 0) return;
    quotaHistoryApi
      .record(fresh)
      .then((res) => {
        if (res.written > 0) setReloadTick((n) => n + 1);
      })
      .catch(() => {
        // Retry on the next change instead of looping on a failing server.
        fresh.forEach((s) => postedRef.current.delete(`${s.auth_name}\u0000${s.label}`));
      });
  }, [current]);

  const names = useMemo(() => entries.map((e) => getQuotaCacheKey(e.file)), [entries]);
  const namesKey = names.join(',');

  useEffect(() => {
    if (!namesKey) {
      setHistory([]);
      return;
    }
    let cancelled = false;
    const from = new Date(Date.now() - HISTORY_DAYS * 86_400_000).toISOString();
    quotaHistoryApi
      .list({ from, auth_names: namesKey })
      .then((rows) => {
        if (!cancelled) setHistory(rows);
      })
      .catch(() => {
        if (!cancelled) setHistory([]);
      });
    return () => {
      cancelled = true;
    };
  }, [namesKey, reloadTick]);

  const rows = useMemo(() => {
    const byKey = new Map<string, QuotaSnapshot[]>();
    history.forEach((s) => {
      const key = `${s.auth_name}\u0000${s.label}`;
      const list = byKey.get(key) ?? [];
      list.push(s);
      byKey.set(key, list);
    });
    const displayName = new Map(entries.map((e) => [getQuotaCacheKey(e.file), e.file.name]));
    return [...byKey.entries()]
      .map(([key, points]) => {
        const [name, label] = key.split('\u0000');
        return { key, name: displayName.get(name) ?? name, label, points };
      })
      .sort((a, b) => a.name.localeCompare(b.name) || a.label.localeCompare(b.label));
  }, [history, entries]);

  if (rows.length === 0 && !latest?.providers.length) return null;
  const toMs = now;
  const lastPoll = Math.max(0, ...(latest?.credentials.map((c) => c.fetched_at_ms) ?? []));
  const pollErrors = latest?.credentials.filter((c) => c.error).length ?? 0;
  const fromMs = toMs - HISTORY_DAYS * 86_400_000;

  return (
    <section className={styles.panel} aria-label={t('quota_history.title')}>
      <header className={styles.head}>
        <h2>{t('quota_history.title')}</h2>
        <div className={styles.headMeta}>
          <span>
            {t('quota_history.subtitle', { days: HISTORY_DAYS })}
            {latest &&
              ` · ${t('quota_history.poll_every', { minutes: Math.round(latest.interval_seconds / 60) })}`}
            {lastPoll > 0 &&
              ` · ${t('quota_history.last_poll', { time: new Date(lastPoll).toLocaleTimeString() })}`}
            {pollErrors > 0 && ` · ${t('quota_history.poll_errors', { count: pollErrors })}`}
          </span>
          <button
            type="button"
            className={styles.pollBtn}
            onClick={() => void pollNow()}
            disabled={polling}
          >
            {polling ? t('quota_history.polling') : t('quota_history.poll_now')}
          </button>
        </div>
      </header>
      {rows.length === 0 && <p className={styles.empty}>{t('quota_history.empty')}</p>}
      <ul className={styles.rows}>
        {rows.map((row) => {
          const last = row.points[row.points.length - 1];
          const min = Math.min(...row.points.map((p) => p.remaining));
          return (
            <li key={row.key}>
              <div className={styles.meta}>
                <span className={styles.name} title={row.name}>
                  {row.name}
                </span>
                <span className={styles.label}>{row.label}</span>
              </div>
              <HistoryLine points={row.points} fromMs={fromMs} toMs={toMs} />
              <div className={styles.values}>
                <b>{Math.round(last.remaining)}%</b>
                <small>{t('quota_history.lowest', { value: Math.round(min) })}</small>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
