import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Select';
import { Sheet } from '@/components/ui/Sheet';
import { ToggleSwitch } from '@/components/ui/ToggleSwitch';
import { IconDownload, IconRefreshCw, IconSearch, IconTrash2 } from '@/components/ui/icons';
import { getTypeLabel } from '@/features/authFiles/constants';
import { apiManagerKeysApi, type ApiManagerKey } from '@/services/api/apiManagerKeys';
import { logsApi, responseDataToText } from '@/services/api/logs';
import { usageEventsApi, type UsageEvent } from '@/services/api/usageAnalytics';
import { useNotificationStore } from '@/stores';
import { copyToClipboard } from '@/utils/clipboard';
import { downloadBlob } from '@/utils/download';
import { getErrorMessage } from '@/utils/helpers';
import { parseRequestLogSections, type RequestLogSection } from './model/requestLogSections';
import styles from './RequestsTab.module.scss';

const PAGE_SIZE = 100;
const POLL_MS = 5000;
const RANGES = [
  { id: '1h', ms: 3_600_000 },
  { id: '24h', ms: 86_400_000 },
  { id: '7d', ms: 7 * 86_400_000 },
  { id: '30d', ms: 30 * 86_400_000 },
] as const;
type RangeId = (typeof RANGES)[number]['id'];

function compact(n: number): string {
  return new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(
    n
  );
}

function usd(n: number): string {
  if (n === 0) return '—';
  return n < 0.01 ? `$${n.toFixed(4)}` : `$${n.toFixed(2)}`;
}

function formatTime(ms: number): string {
  const d = new Date(ms);
  return d.toLocaleString(undefined, {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

type LogState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; text: string; sections: RequestLogSection[] }
  | { status: 'missing'; message: string };

function RequestDetail({
  event,
  attempts,
  keyName,
  onClose,
  onFilterTrace,
}: {
  event: UsageEvent | null;
  attempts: UsageEvent[];
  keyName: (id: string) => string;
  onClose: () => void;
  onFilterTrace: (trace: string) => void;
}) {
  const { t } = useTranslation();
  const { showNotification } = useNotificationStore();
  const [log, setLog] = useState<LogState>({ status: 'idle' });
  const traceId = event?.trace_id ?? '';

  useEffect(() => {
    if (!traceId) {
      setLog({ status: 'idle' });
      return;
    }
    let cancelled = false;
    setLog({ status: 'loading' });
    logsApi
      .downloadRequestLogById(traceId)
      .then((res) => responseDataToText(res.data))
      .then((text) => {
        if (!cancelled) setLog({ status: 'ready', text, sections: parseRequestLogSections(text) });
      })
      .catch((err: unknown) => {
        if (!cancelled) setLog({ status: 'missing', message: getErrorMessage(err) });
      });
    return () => {
      cancelled = true;
    };
  }, [traceId]);

  const copy = async (text: string) => {
    const ok = await copyToClipboard(text);
    showNotification(ok ? t('logs.copy_success') : t('logs.copy_failed'), ok ? 'success' : 'error');
  };

  const fields: [string, string][] = event
    ? [
        [t('logs.req_time'), new Date(event.ts_ms).toLocaleString()],
        [t('logs.req_status'), event.ok ? 'OK' : String(event.status_code || 'ERR')],
        [t('logs.req_model'), event.model || '—'],
        [t('logs.req_alias'), event.alias || '—'],
        [t('logs.req_provider'), event.provider ? getTypeLabel(t, event.provider) : '—'],
        [t('logs.req_account'), event.auth_id || '—'],
        [t('logs.req_key'), keyName(event.api_key_id)],
        [t('logs.req_tier'), event.service_tier || '—'],
        [t('logs.req_tokens_in'), event.tokens_in.toLocaleString()],
        [t('logs.req_tokens_out'), event.tokens_out.toLocaleString()],
        [t('logs.req_tokens_cached'), event.tokens_cached.toLocaleString()],
        [t('logs.req_tokens_reasoning'), event.tokens_reasoning.toLocaleString()],
        [t('logs.req_cost'), usd(event.cost_usd)],
        [t('logs.req_latency'), `${event.latency_ms} ms`],
        [t('logs.req_ttft'), event.ttft_ms ? `${event.ttft_ms} ms` : '—'],
        [t('logs.req_stream'), event.stream ? t('logs.req_yes') : t('logs.req_no')],
        [t('logs.req_trace'), event.trace_id || '—'],
      ]
    : [];

  return (
    <Sheet
      open={event !== null}
      onClose={onClose}
      size="lg"
      eyebrow={t('logs.requests_tab')}
      title={event ? event.model || t('logs.req_unknown') : undefined}
    >
      {event && (
        <div className={styles.detail}>
          <dl className={styles.fields}>
            {fields.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd title={value}>{value}</dd>
              </div>
            ))}
          </dl>

          {attempts.length > 1 && (
            <section className={styles.block}>
              <h3>{t('logs.req_attempts', { count: attempts.length })}</h3>
              <ol className={styles.attempts}>
                {attempts.map((a) => (
                  <li key={a.id} data-current={a.id === event.id || undefined}>
                    <span className={styles.statusDot} data-ok={a.ok || undefined} />
                    <span className={styles.mono}>{a.model}</span>
                    <span className={styles.muted}>
                      {a.provider ? getTypeLabel(t, a.provider) : ''} · {a.auth_id || '—'}
                    </span>
                    <span className={styles.muted}>
                      {a.ok ? 'OK' : a.status_code || 'ERR'} · {a.latency_ms} ms
                    </span>
                  </li>
                ))}
              </ol>
            </section>
          )}

          <section className={styles.block}>
            <div className={styles.blockHead}>
              <h3>{t('logs.req_log')}</h3>
              <div className={styles.blockActions}>
                {traceId && (
                  <button
                    type="button"
                    className={styles.ghostBtn}
                    onClick={() => onFilterTrace(traceId)}
                  >
                    {t('logs.req_filter_trace')}
                  </button>
                )}
                {log.status === 'ready' && (
                  <>
                    <button
                      type="button"
                      className={styles.ghostBtn}
                      onClick={() => void copy(log.text)}
                    >
                      {t('logs.req_copy_all')}
                    </button>
                    <button
                      type="button"
                      className={styles.ghostBtn}
                      onClick={() =>
                        downloadBlob({
                          filename: `request-${traceId}.log`,
                          blob: new Blob([log.text], { type: 'text/plain' }),
                        })
                      }
                    >
                      <IconDownload size={13} />
                    </button>
                  </>
                )}
              </div>
            </div>
            {log.status === 'loading' && <p className={styles.muted}>{t('logs.loading')}</p>}
            {(log.status === 'idle' || log.status === 'missing') && (
              <p className={styles.notice}>{t('logs.req_log_missing')}</p>
            )}
            {log.status === 'ready' &&
              log.sections.map((section, i) => (
                <details key={`${section.title}-${i}`} className={styles.section} open={i < 3}>
                  <summary>
                    <span>{section.title}</span>
                    <button
                      type="button"
                      className={styles.ghostBtn}
                      onClick={(e) => {
                        e.preventDefault();
                        void copy(section.json ?? section.body);
                      }}
                    >
                      {t('logs.req_copy')}
                    </button>
                  </summary>
                  <pre className={styles.code}>{section.json ?? (section.body || '—')}</pre>
                </details>
              ))}
          </section>
        </div>
      )}
    </Sheet>
  );
}

export function RequestsTab() {
  const { t } = useTranslation();
  const { showNotification, showConfirmation } = useNotificationStore();
  const [range, setRange] = useState<RangeId>('24h');
  const [status, setStatus] = useState<'' | 'ok' | 'error'>('');
  const [provider, setProvider] = useState('');
  const [model, setModel] = useState('');
  const [keyId, setKeyId] = useState('');
  const [traceId, setTraceId] = useState('');
  const [search, setSearch] = useState('');
  const [live, setLive] = useState(false);
  const [events, setEvents] = useState<UsageEvent[]>([]);
  const [facets, setFacets] = useState<{ models: string[]; providers: string[] }>({
    models: [],
    providers: [],
  });
  const [keys, setKeys] = useState<ApiManagerKey[]>([]);
  const [loading, setLoading] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<UsageEvent | null>(null);

  const query = useCallback(() => {
    const ms = RANGES.find((r) => r.id === range)?.ms ?? 86_400_000;
    const now = Date.now();
    return {
      from: new Date(now - ms).toISOString(),
      to: new Date(now + 60_000).toISOString(),
      status,
      provider: provider || undefined,
      model: model || undefined,
      api_key_ids: keyId || undefined,
      trace_id: traceId || undefined,
      limit: PAGE_SIZE,
    };
  }, [range, status, provider, model, keyId, traceId]);

  const load = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      setError('');
      try {
        const res = await usageEventsApi.list({ ...query(), facets: 1 });
        setEvents(res.events);
        setHasMore(res.events.length === PAGE_SIZE);
        setFacets({ models: res.models ?? [], providers: res.providers ?? [] });
      } catch (err) {
        setError(getErrorMessage(err, t('logs.req_load_error')));
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [query, t]
  );

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!live) return;
    const id = window.setInterval(() => void load(true), POLL_MS);
    return () => window.clearInterval(id);
  }, [live, load]);

  useEffect(() => {
    apiManagerKeysApi
      .list()
      .then(setKeys)
      .catch(() => setKeys([]));
  }, []);

  const loadMore = async () => {
    const last = events[events.length - 1];
    if (!last) return;
    setLoading(true);
    try {
      const res = await usageEventsApi.list({ ...query(), before_id: last.id });
      setEvents((prev) => [...prev, ...res.events]);
      setHasMore(res.events.length === PAGE_SIZE);
    } catch (err) {
      setError(getErrorMessage(err, t('logs.req_load_error')));
    } finally {
      setLoading(false);
    }
  };

  const keyName = useCallback(
    (id: string) => (id ? (keys.find((k) => k.id === id)?.name ?? id) : '—'),
    [keys]
  );

  // Attempts share a trace id; order them oldest first to number "attempt n of m".
  const attemptsByTrace = useMemo(() => {
    const map = new Map<string, UsageEvent[]>();
    events.forEach((e) => {
      if (!e.trace_id) return;
      const list = map.get(e.trace_id) ?? [];
      list.push(e);
      map.set(e.trace_id, list);
    });
    map.forEach((list) => list.sort((a, b) => a.id - b.id));
    return map;
  }, [events]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return events;
    return events.filter((e) =>
      [e.model, e.alias, e.auth_id, e.trace_id, e.provider, keyName(e.api_key_id)].some((v) =>
        v.toLowerCase().includes(q)
      )
    );
  }, [events, search, keyName]);

  const exportJson = () => {
    downloadBlob({
      filename: `requests-${new Date().toISOString().slice(0, 19)}.json`,
      blob: new Blob([JSON.stringify(visible, null, 2)], { type: 'application/json' }),
    });
  };

  const clearAll = () => {
    showConfirmation({
      title: t('logs.req_clear_title'),
      message: t('logs.req_clear_message'),
      variant: 'danger',
      confirmText: t('logs.req_clear'),
      onConfirm: async () => {
        try {
          await usageEventsApi.clear();
          showNotification(t('logs.req_cleared'), 'success');
          await load();
        } catch (err) {
          showNotification(getErrorMessage(err), 'error');
        }
      },
    });
  };

  const opt = (values: string[], allLabel: string, label = (v: string) => v) => [
    { value: '', label: allLabel },
    ...values.map((v) => ({ value: v, label: label(v) })),
  ];

  return (
    <div className={styles.wrap}>
      <div className={styles.toolbar}>
        <div className={styles.segmented} role="group" aria-label={t('logs.req_range')}>
          {RANGES.map((r) => (
            <button
              key={r.id}
              type="button"
              className={styles.segment}
              data-active={range === r.id || undefined}
              onClick={() => setRange(r.id)}
            >
              {t(`logs.req_range_${r.id}`)}
            </button>
          ))}
        </div>
        <div className={styles.filter}>
          <Select
            value={status}
            options={[
              { value: '', label: t('logs.req_all_status') },
              { value: 'ok', label: t('logs.req_ok') },
              { value: 'error', label: t('logs.req_error') },
            ]}
            onChange={(v) => setStatus(v as '' | 'ok' | 'error')}
            ariaLabel={t('logs.req_status')}
          />
        </div>
        <div className={styles.filter}>
          <Select
            value={provider}
            options={opt(facets.providers, t('logs.req_all_providers'), (v) => getTypeLabel(t, v))}
            onChange={setProvider}
            ariaLabel={t('logs.req_provider')}
          />
        </div>
        <div className={styles.filter}>
          <Select
            value={model}
            options={opt(facets.models, t('logs.req_all_models'))}
            onChange={setModel}
            ariaLabel={t('logs.req_model')}
          />
        </div>
        <div className={styles.filter}>
          <Select
            value={keyId}
            options={[
              { value: '', label: t('logs.req_all_keys') },
              ...keys.map((k) => ({ value: k.id, label: k.name })),
            ]}
            onChange={setKeyId}
            ariaLabel={t('logs.req_key')}
          />
        </div>
        <label className={styles.search}>
          <IconSearch size={14} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('logs.req_search')}
          />
        </label>
      </div>

      <div className={styles.subbar}>
        <span className={styles.muted}>
          {t('logs.req_count', { count: visible.length })}
          {traceId && (
            <button type="button" className={styles.traceChip} onClick={() => setTraceId('')}>
              {t('logs.req_trace')}: {traceId} ×
            </button>
          )}
        </span>
        <div className={styles.subActions}>
          <ToggleSwitch checked={live} onChange={setLive} label={t('logs.req_live')} />
          <Button size="sm" variant="secondary" onClick={() => void load()} loading={loading}>
            <IconRefreshCw size={14} />
            {t('logs.refresh_button')}
          </Button>
          <Button size="sm" variant="secondary" onClick={exportJson} disabled={!visible.length}>
            <IconDownload size={14} />
            JSON
          </Button>
          <Button size="sm" variant="danger" onClick={clearAll}>
            <IconTrash2 size={14} />
            {t('logs.req_clear')}
          </Button>
        </div>
      </div>

      {error && <div className={styles.error}>{error}</div>}

      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>{t('logs.req_time')}</th>
              <th>{t('logs.req_status')}</th>
              <th>{t('logs.req_model')}</th>
              <th>{t('logs.req_provider')}</th>
              <th>{t('logs.req_account')}</th>
              <th>{t('logs.req_key')}</th>
              <th className={styles.num}>{t('logs.req_tokens')}</th>
              <th className={styles.num}>{t('logs.req_cost')}</th>
              <th className={styles.num}>{t('logs.req_latency')}</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((e) => {
              const attempts = e.trace_id ? (attemptsByTrace.get(e.trace_id) ?? []) : [];
              const index = attempts.findIndex((a) => a.id === e.id);
              return (
                <tr
                  key={e.id}
                  onClick={() => setSelected(e)}
                  tabIndex={0}
                  onKeyDown={(ev) => ev.key === 'Enter' && setSelected(e)}
                >
                  <td className={styles.mono}>{formatTime(e.ts_ms)}</td>
                  <td>
                    <span className={styles.status} data-ok={e.ok || undefined}>
                      {e.ok ? 'OK' : e.status_code || 'ERR'}
                    </span>
                    {attempts.length > 1 && (
                      <span
                        className={styles.attemptBadge}
                        title={t('logs.req_attempts', { count: attempts.length })}
                      >
                        {index + 1}/{attempts.length}
                      </span>
                    )}
                  </td>
                  <td className={styles.modelCell} title={e.model}>
                    <span className={styles.mono}>{e.model || '—'}</span>
                    {e.alias && e.alias !== e.model && (
                      <span className={styles.aliasBadge} title={e.alias}>
                        {e.alias}
                      </span>
                    )}
                    {e.stream && <span className={styles.streamBadge}>SSE</span>}
                  </td>
                  <td>{e.provider ? getTypeLabel(t, e.provider) : '—'}</td>
                  <td className={styles.ellipsis} title={e.auth_id}>
                    {e.auth_id || '—'}
                  </td>
                  <td className={styles.ellipsis}>{keyName(e.api_key_id)}</td>
                  <td className={styles.num} title={`${e.tokens_in} / ${e.tokens_out}`}>
                    {compact(e.tokens_in)} / {compact(e.tokens_out)}
                    {e.tokens_cached > 0 && (
                      <small className={styles.muted}> ({compact(e.tokens_cached)} cache)</small>
                    )}
                  </td>
                  <td className={styles.num}>{usd(e.cost_usd)}</td>
                  <td className={styles.num}>
                    {e.latency_ms} ms
                    {e.ttft_ms > 0 && <small className={styles.muted}> · {e.ttft_ms}</small>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!loading && visible.length === 0 && <p className={styles.empty}>{t('logs.req_empty')}</p>}
      </div>

      {hasMore && (
        <div className={styles.more}>
          <Button size="sm" variant="secondary" onClick={() => void loadMore()} loading={loading}>
            {t('logs.req_load_more')}
          </Button>
        </div>
      )}

      <RequestDetail
        event={selected}
        attempts={selected?.trace_id ? (attemptsByTrace.get(selected.trace_id) ?? []) : []}
        keyName={keyName}
        onClose={() => setSelected(null)}
        onFilterTrace={(trace) => {
          setSelected(null);
          setTraceId(trace);
        }}
      />
    </div>
  );
}
