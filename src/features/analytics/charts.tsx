import { useId, useState, type ReactNode } from 'react';
import { SERIES_COLORS, compactNumber, formatUsd } from './format';
import styles from './AnalyticsPage.module.scss';

/** Share of the plot height the tallest value reaches; the rest is headroom for the tooltip. */
const PLOT_SCALE = 0.9;

type Point = [number, number];

/**
 * Monotone cubic curve through points (Fritsch–Carlson): smooth, and never overshoots between
 * samples, so a zero day stays at zero. Starts with "M"; callers swap it for "L" to continue a path.
 */
function smoothPath(pts: Point[]): string {
  const n = pts.length;
  if (n === 0) return '';
  const f = (v: number) => v.toFixed(2);
  if (n === 1) return `M${f(pts[0][0])},${f(pts[0][1])}`;
  const dx: number[] = [];
  const m: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx.push(pts[i + 1][0] - pts[i][0]);
    m.push(dx[i] === 0 ? 0 : (pts[i + 1][1] - pts[i][1]) / dx[i]);
  }
  const t = pts.map((_, i) => {
    if (i === 0) return m[0];
    if (i === n - 1) return m[n - 2];
    return m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2;
  });
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) {
      t[i] = 0;
      t[i + 1] = 0;
      continue;
    }
    const a = t[i] / m[i];
    const b = t[i + 1] / m[i];
    const s = a * a + b * b;
    if (s > 9) {
      const tau = 3 / Math.sqrt(s);
      t[i] = tau * a * m[i];
      t[i + 1] = tau * b * m[i];
    }
  }
  let d = `M${f(pts[0][0])},${f(pts[0][1])}`;
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[i + 1];
    const h = dx[i] / 3;
    d += ` C${f(x0 + h)},${f(y0 + t[i] * h)} ${f(x1 - h)},${f(y1 - t[i + 1] * h)} ${f(x1)},${f(y1)}`;
  }
  return d;
}

/** Unique, url()-safe id prefix for SVG gradients of one chart instance. */
function useSvgId(): string {
  return `an${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
}

/** Hover tooltip anchored to a horizontal ratio inside a chart box. */
function Tooltip({ ratio, children }: { ratio: number; children: ReactNode }) {
  const shift = ratio < 0.15 ? '-10%' : ratio > 0.85 ? '-90%' : '-50%';
  return (
    <div
      className={styles.tooltip}
      style={{ left: `${ratio * 100}%`, transform: `translateX(${shift})` }}
    >
      {children}
    </div>
  );
}

/** Dashed guides at quarter heights with their values on the left edge. */
function Gridlines({ max, format }: { max: number; format: (v: number) => string }) {
  return (
    <div className={styles.grid} aria-hidden="true">
      {[1, 0.75, 0.5, 0.25].map((k) => (
        <span key={k} style={{ bottom: `${k * PLOT_SCALE * 100}%` }}>
          <em>{format(max * k)}</em>
        </span>
      ))}
    </div>
  );
}

/** Up to seven evenly spaced day labels under a chart. */
function AxisLabels({ labels, centered }: { labels: string[]; centered: boolean }) {
  const n = labels.length;
  if (n === 0) return null;
  const count = Math.min(n, 7);
  const idx = Array.from(
    new Set(
      Array.from({ length: count }, (_, k) => Math.round((k * (n - 1)) / Math.max(1, count - 1)))
    )
  );
  const pos = (i: number) => (centered ? (i + 0.5) / n : n <= 1 ? 0.5 : i / (n - 1));
  return (
    <div className={styles.xAxis}>
      {idx.map((i) => (
        <span key={i} style={{ left: `${pos(i) * 100}%` }}>
          {labels[i].slice(5)}
        </span>
      ))}
    </div>
  );
}

export interface TrendPoint {
  label: string;
  input: number;
  output: number;
  cost: number;
  requests: number;
}

/** Stacked input/output token bars per day with a smooth cost line on its own scale. */
export function TrendChart({
  points,
  labels,
}: {
  points: TrendPoint[];
  labels: { input: string; output: string; cost: string; requests: string };
}) {
  const gid = useSvgId();
  const [active, setActive] = useState<number | null>(null);
  const maxTokens = Math.max(1, ...points.map((p) => p.input + p.output));
  const maxCost = Math.max(0, ...points.map((p) => p.cost));
  const n = Math.max(points.length, 1);
  const costPts: Point[] = points.map((p, i) => [
    ((i + 0.5) / n) * 100,
    maxCost > 0 ? 100 - (p.cost / maxCost) * PLOT_SCALE * 100 : 100,
  ]);
  const costLine = smoothPath(costPts);
  const costArea =
    costPts.length > 1
      ? `${costLine} L${costPts[costPts.length - 1][0].toFixed(2)},100 L${costPts[0][0].toFixed(2)},100 Z`
      : '';
  const cur = active === null ? null : points[active];

  return (
    <div className={styles.chartBox}>
      <div className={styles.legend}>
        <span>
          <i style={{ background: SERIES_COLORS[0] }} />
          {labels.input}
        </span>
        <span>
          <i style={{ background: SERIES_COLORS[1] }} />
          {labels.output}
        </span>
        <span>
          <i className={styles.legendLine} />
          {labels.cost}
        </span>
      </div>
      <div className={styles.plotArea} onMouseLeave={() => setActive(null)}>
        <Gridlines max={maxTokens} format={compactNumber} />
        <div className={styles.bars}>
          {points.map((p, i) => (
            <div
              key={p.label}
              className={styles.barCol}
              data-dim={active !== null && active !== i ? '' : undefined}
              style={{ animationDelay: `${Math.min(i * 18, 400)}ms` }}
            >
              <span
                className={styles.barStack}
                style={{ height: `${((p.input + p.output) / maxTokens) * PLOT_SCALE * 100}%` }}
              >
                <span style={{ flexGrow: p.output, background: SERIES_COLORS[1] }} />
                <span style={{ flexGrow: p.input, background: SERIES_COLORS[0] }} />
              </span>
            </div>
          ))}
        </div>
        {maxCost > 0 && (
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className={`${styles.svg} ${styles.overlay} ${styles.reveal}`}
            aria-hidden="true"
          >
            <defs>
              <linearGradient id={`${gid}c`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--text-primary)" stopOpacity="0.12" />
                <stop offset="100%" stopColor="var(--text-primary)" stopOpacity="0" />
              </linearGradient>
            </defs>
            {costArea && <path d={costArea} fill={`url(#${gid}c)`} />}
            <path d={costLine} className={styles.costLine} vectorEffect="non-scaling-stroke" />
          </svg>
        )}
        {cur && active !== null && maxCost > 0 && (
          <span
            className={styles.dot}
            style={{
              left: `${costPts[active][0]}%`,
              top: `${costPts[active][1]}%`,
              background: 'var(--text-primary)',
            }}
          />
        )}
        <div className={styles.hitRow}>
          {points.map((p, i) => (
            <span key={p.label} onMouseEnter={() => setActive(i)} />
          ))}
        </div>
        {cur && active !== null && (
          <Tooltip ratio={(active + 0.5) / n}>
            <b>{cur.label}</b>
            <span>
              {labels.requests}: {cur.requests.toLocaleString()}
            </span>
            <span>
              <i style={{ background: SERIES_COLORS[0] }} />
              {labels.input}: {cur.input.toLocaleString()}
            </span>
            <span>
              <i style={{ background: SERIES_COLORS[1] }} />
              {labels.output}: {cur.output.toLocaleString()}
            </span>
            <span>
              {labels.cost}: {formatUsd(cur.cost)}
            </span>
          </Tooltip>
        )}
      </div>
      <AxisLabels labels={points.map((p) => p.label)} centered />
    </div>
  );
}

export interface AreaSeries {
  name: string;
  values: number[];
}

/** Stacked smooth areas of per-day values; series order is bottom to top. */
export function StackedAreaChart({ labels, series }: { labels: string[]; series: AreaSeries[] }) {
  const gid = useSvgId();
  const [active, setActive] = useState<number | null>(null);
  const totals = labels.map((_, i) => series.reduce((sum, s) => sum + (s.values[i] ?? 0), 0));
  const max = Math.max(1, ...totals);
  const n = labels.length;
  const x = (i: number) => (n <= 1 ? 50 : (i / (n - 1)) * 100);
  const y = (v: number) => 100 - (v / max) * PLOT_SCALE * 100;
  const base: number[] = new Array(n).fill(0);
  const layers = series.map((s) => {
    const lower = [...base];
    const upper = base.map((b, i) => b + (s.values[i] ?? 0));
    upper.forEach((v, i) => (base[i] = v));
    const top: Point[] = upper.map((v, i) => [x(i), y(v)]);
    const bottom: Point[] = lower.map((v, i) => [x(i), y(v)] as Point).reverse();
    const line = smoothPath(top);
    return { line, area: `${line} ${smoothPath(bottom).replace(/^M/, 'L')} Z`, top };
  });
  const color = (i: number) => SERIES_COLORS[i % SERIES_COLORS.length];

  return (
    <div className={styles.chartBox}>
      <div className={styles.legend}>
        {series.map((s, i) => (
          <span key={s.name} title={s.name}>
            <i style={{ background: color(i) }} />
            {s.name}
          </span>
        ))}
      </div>
      <div className={styles.plotArea} onMouseLeave={() => setActive(null)}>
        <Gridlines max={max} format={compactNumber} />
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className={`${styles.svg} ${styles.reveal}`}
          aria-hidden="true"
        >
          <defs>
            {series.map((s, i) => (
              <linearGradient key={s.name} id={`${gid}${i}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={color(i)} stopOpacity="0.55" />
                <stop offset="100%" stopColor={color(i)} stopOpacity="0.12" />
              </linearGradient>
            ))}
          </defs>
          {layers.map((l, i) => (
            <g key={series[i].name}>
              <path d={l.area} fill={`url(#${gid}${i})`} />
              <path
                d={l.line}
                fill="none"
                stroke={color(i)}
                strokeWidth={2}
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
            </g>
          ))}
          {active !== null && (
            <line
              x1={x(active)}
              x2={x(active)}
              y1={0}
              y2={100}
              className={styles.cursorLine}
              vectorEffect="non-scaling-stroke"
            />
          )}
        </svg>
        {active !== null &&
          layers.map((l, i) =>
            (series[i].values[active] ?? 0) > 0 ? (
              <span
                key={series[i].name}
                className={styles.dot}
                style={{
                  left: `${l.top[active][0]}%`,
                  top: `${l.top[active][1]}%`,
                  background: color(i),
                }}
              />
            ) : null
          )}
        <div className={styles.hitRow}>
          {labels.map((l, i) => (
            <span key={l} onMouseEnter={() => setActive(i)} />
          ))}
        </div>
        {active !== null && (
          <Tooltip ratio={n <= 1 ? 0.5 : active / (n - 1)}>
            <b>{labels[active]}</b>
            {series
              .map((s, i) => ({ s, i }))
              .filter(({ s }) => (s.values[active] ?? 0) > 0)
              .reverse()
              .map(({ s, i }) => (
                <span key={s.name}>
                  <i style={{ background: color(i) }} />
                  {s.name}: {compactNumber(s.values[active] ?? 0)}
                </span>
              ))}
          </Tooltip>
        )}
      </div>
      <AxisLabels labels={labels} centered={false} />
    </div>
  );
}

export interface DonutItem {
  label: string;
  value: number;
}

/** Donut with a legend; hovering a slice or legend row highlights it and shows it in the center. */
export function DonutChart({
  items,
  format,
  centerLabel,
}: {
  items: DonutItem[];
  format: (v: number) => string;
  centerLabel: string;
}) {
  const [active, setActive] = useState<number | null>(null);
  const total = items.reduce((sum, item) => sum + item.value, 0);
  const r = 15.915; // circumference 100 makes dash lengths equal to percentages
  const visible = items.filter((item) => item.value > 0).length;
  const gap = visible > 1 ? 0.8 : 0;
  let offset = 25;
  const cur = active === null ? null : items[active];
  return (
    <div className={styles.donut} onMouseLeave={() => setActive(null)}>
      <svg viewBox="0 0 42 42" className={styles.donutSvg} aria-hidden="true">
        <circle cx="21" cy="21" r={r} className={styles.donutTrack} />
        {total > 0 &&
          items.map((item, i) => {
            const pct = (item.value / total) * 100;
            const len = Math.max(0, pct - gap);
            const el = (
              <circle
                key={item.label}
                cx="21"
                cy="21"
                r={r}
                fill="none"
                className={styles.donutSlice}
                data-dim={active !== null && active !== i ? '' : undefined}
                stroke={SERIES_COLORS[i % SERIES_COLORS.length]}
                strokeWidth={active === i ? 6 : 5}
                strokeDasharray={`${len} ${100 - len}`}
                strokeDashoffset={offset}
                onMouseEnter={() => setActive(i)}
              />
            );
            offset -= pct;
            return el;
          })}
        <text x="21" y="20.5" className={styles.donutValue}>
          {format(cur ? cur.value : total)}
        </text>
        <text x="21" y="25.5" className={styles.donutLabel}>
          {cur && total > 0 ? `${((cur.value / total) * 100).toFixed(1)}%` : centerLabel}
        </text>
      </svg>
      <ul className={styles.donutLegend}>
        {items.map((item, i) => (
          <li
            key={item.label}
            data-active={active === i || undefined}
            onMouseEnter={() => setActive(i)}
          >
            <i style={{ background: SERIES_COLORS[i % SERIES_COLORS.length] }} />
            <span className={styles.donutName} title={item.label}>
              {item.label}
            </span>
            <b>{format(item.value)}</b>
            <small>{total > 0 ? `${((item.value / total) * 100).toFixed(1)}%` : '0%'}</small>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** GitHub-style calendar: one column per week, one cell per day, shade by value. */
export function ActivityHeatmap({
  days,
  format,
}: {
  days: { date: string; value: number }[];
  format: (v: number) => string;
}) {
  const max = Math.max(1, ...days.map((d) => d.value));
  const first = days.length ? new Date(`${days[0].date}T00:00:00Z`).getUTCDay() : 0;
  // Monday-first rows: pad the first week so weekdays line up.
  const pad = (first + 6) % 7;
  const cells: ({ date: string; value: number } | null)[] = [...new Array(pad).fill(null), ...days];
  const weeks: (typeof cells)[] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  const level = (v: number) => (v <= 0 ? 0 : Math.min(4, Math.ceil((v / max) * 4)));
  return (
    <div className={styles.heatmap}>
      {weeks.map((week, wi) => (
        <div key={wi} className={styles.heatCol}>
          {week.map((cell, di) =>
            cell ? (
              <span
                key={cell.date}
                className={styles.heatCell}
                data-level={level(cell.value)}
                title={`${cell.date}: ${format(cell.value)}`}
              />
            ) : (
              <span key={`pad-${di}`} className={styles.heatPad} />
            )
          )}
        </div>
      ))}
    </div>
  );
}

export interface KeyHourRow {
  name: string;
  /** Requests per local hour, index 0-23. */
  hours: number[];
  total: number;
}

/** API keys × hour of day; each row is scaled to its own peak so every key's rhythm shows. */
export function KeyHourHeatmap({
  rows,
  format,
  peakLabel,
}: {
  rows: KeyHourRow[];
  format: (v: number) => string;
  peakLabel: string;
}) {
  const hour = (h: number) => `${String(h).padStart(2, '0')}:00`;
  return (
    <div className={styles.keyHours}>
      <div className={styles.keyHoursGrid}>
        <span />
        {Array.from({ length: 24 }, (_, h) => (
          <span key={h} className={styles.keyHoursTick}>
            {String(h).padStart(2, '0')}
          </span>
        ))}
        <span className={styles.keyHoursTick}>{peakLabel}</span>
        {rows.map((row) => {
          const max = Math.max(1, ...row.hours);
          const peak = row.hours.indexOf(Math.max(...row.hours));
          const level = (v: number) => (v <= 0 ? 0 : Math.min(4, Math.ceil((v / max) * 4)));
          return (
            <div key={row.name} className={styles.keyHoursRow}>
              <span className={styles.keyHoursName} title={row.name}>
                {row.name}
              </span>
              {row.hours.map((v, h) => (
                <span
                  key={h}
                  className={styles.heatCell}
                  data-level={level(v)}
                  title={`${row.name} · ${hour(h)}–${hour((h + 1) % 24)} · ${format(v)}`}
                />
              ))}
              <span className={styles.keyHoursPeak}>
                {row.total > 0 ? hour(peak) : '—'}
                <small>{format(row.total)}</small>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Horizontal bars for small categorical sets such as weekdays. */
export function BarList({ items, format }: { items: DonutItem[]; format: (v: number) => string }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <ul className={styles.barList}>
      {items.map((item) => (
        <li key={item.label}>
          <span className={styles.barLabel}>{item.label}</span>
          <span className={styles.barTrack}>
            <span className={styles.barFill} style={{ width: `${(item.value / max) * 100}%` }} />
          </span>
          <b>{format(item.value)}</b>
        </li>
      ))}
    </ul>
  );
}
