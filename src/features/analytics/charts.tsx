import { useState, type ReactNode } from 'react';
import { SERIES_COLORS, compactNumber, formatUsd } from './format';
import styles from './AnalyticsPage.module.scss';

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

export interface TrendPoint {
  label: string;
  input: number;
  output: number;
  cost: number;
  requests: number;
}

/** Stacked input/output token bars per day with a cost line on its own scale. */
export function TrendChart({
  points,
  labels,
}: {
  points: TrendPoint[];
  labels: { input: string; output: string; cost: string; requests: string };
}) {
  const [active, setActive] = useState<number | null>(null);
  const maxTokens = Math.max(1, ...points.map((p) => p.input + p.output));
  const maxCost = Math.max(0, ...points.map((p) => p.cost));
  const w = 100 / Math.max(points.length, 1);
  const costPath = points
    .map((p, i) => {
      const x = (i + 0.5) * w;
      const y = maxCost > 0 ? 100 - (p.cost / maxCost) * 92 : 100;
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(2)},${y.toFixed(2)}`;
    })
    .join(' ');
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
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className={styles.svg}
          aria-hidden="true"
        >
          {points.map((p, i) => {
            const inH = (p.input / maxTokens) * 92;
            const outH = (p.output / maxTokens) * 92;
            const x = i * w + w * 0.18;
            const bw = w * 0.64;
            return (
              <g key={p.label} opacity={active === null || active === i ? 1 : 0.45}>
                <rect x={x} y={100 - inH} width={bw} height={inH} fill={SERIES_COLORS[0]} />
                <rect x={x} y={100 - inH - outH} width={bw} height={outH} fill={SERIES_COLORS[1]} />
              </g>
            );
          })}
          {maxCost > 0 && (
            <path d={costPath} className={styles.costLine} vectorEffect="non-scaling-stroke" />
          )}
        </svg>
        <div className={styles.hitRow}>
          {points.map((p, i) => (
            <span key={p.label} onMouseEnter={() => setActive(i)} />
          ))}
        </div>
        {cur && active !== null && (
          <Tooltip ratio={(active + 0.5) / points.length}>
            <b>{cur.label}</b>
            <span>
              {labels.requests}: {cur.requests.toLocaleString()}
            </span>
            <span>
              {labels.input}: {cur.input.toLocaleString()}
            </span>
            <span>
              {labels.output}: {cur.output.toLocaleString()}
            </span>
            <span>
              {labels.cost}: {formatUsd(cur.cost)}
            </span>
          </Tooltip>
        )}
      </div>
      <AxisLabels labels={points.map((p) => p.label)} />
    </div>
  );
}

function AxisLabels({ labels }: { labels: string[] }) {
  if (labels.length === 0) return null;
  const idx = Array.from(new Set([0, Math.floor((labels.length - 1) / 2), labels.length - 1]));
  return (
    <div className={styles.xAxis}>
      {idx.map((i) => (
        <span key={i} style={{ left: `${((i + 0.5) / labels.length) * 100}%` }}>
          {labels[i].slice(5)}
        </span>
      ))}
    </div>
  );
}

export interface AreaSeries {
  name: string;
  values: number[];
}

/** Stacked area of per-day values; series order is bottom to top. */
export function StackedAreaChart({ labels, series }: { labels: string[]; series: AreaSeries[] }) {
  const [active, setActive] = useState<number | null>(null);
  const totals = labels.map((_, i) => series.reduce((sum, s) => sum + (s.values[i] ?? 0), 0));
  const max = Math.max(1, ...totals);
  const n = labels.length;
  const x = (i: number) => (n <= 1 ? 50 : (i / (n - 1)) * 100);
  const base: number[] = new Array(n).fill(0);
  const paths = series.map((s) => {
    const lower = [...base];
    const upper = base.map((b, i) => b + (s.values[i] ?? 0));
    upper.forEach((v, i) => (base[i] = v));
    const pt = (v: number, i: number) => `${x(i).toFixed(2)},${(100 - (v / max) * 94).toFixed(2)}`;
    const top = upper.map(pt);
    const bottom = lower.map(pt).reverse();
    return `M${top.join(' L')} L${bottom.join(' L')} Z`;
  });

  return (
    <div className={styles.chartBox}>
      <div className={styles.legend}>
        {series.map((s, i) => (
          <span key={s.name} title={s.name}>
            <i style={{ background: SERIES_COLORS[i % SERIES_COLORS.length] }} />
            {s.name}
          </span>
        ))}
      </div>
      <div className={styles.plotArea} onMouseLeave={() => setActive(null)}>
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className={styles.svg}
          aria-hidden="true"
        >
          {paths.map((d, i) => (
            <path
              key={series[i].name}
              d={d}
              fill={SERIES_COLORS[i % SERIES_COLORS.length]}
              fillOpacity={0.55}
              stroke={SERIES_COLORS[i % SERIES_COLORS.length]}
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
            />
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
                  <i style={{ background: SERIES_COLORS[i % SERIES_COLORS.length] }} />
                  {s.name}: {compactNumber(s.values[active] ?? 0)}
                </span>
              ))}
          </Tooltip>
        )}
      </div>
      <AxisLabels labels={labels} />
    </div>
  );
}

export interface DonutItem {
  label: string;
  value: number;
}

/** Donut with a legend; values are shares of the sum. */
export function DonutChart({
  items,
  format,
  centerLabel,
}: {
  items: DonutItem[];
  format: (v: number) => string;
  centerLabel: string;
}) {
  const total = items.reduce((sum, item) => sum + item.value, 0);
  const r = 15.915; // circumference 100 makes dash lengths equal to percentages
  let offset = 25;
  return (
    <div className={styles.donut}>
      <svg viewBox="0 0 42 42" className={styles.donutSvg} aria-hidden="true">
        <circle cx="21" cy="21" r={r} className={styles.donutTrack} />
        {total > 0 &&
          items.map((item, i) => {
            const pct = (item.value / total) * 100;
            const el = (
              <circle
                key={item.label}
                cx="21"
                cy="21"
                r={r}
                fill="none"
                stroke={SERIES_COLORS[i % SERIES_COLORS.length]}
                strokeWidth="5"
                strokeDasharray={`${pct} ${100 - pct}`}
                strokeDashoffset={offset}
              />
            );
            offset -= pct;
            return el;
          })}
        <text x="21" y="20.5" className={styles.donutValue}>
          {format(total)}
        </text>
        <text x="21" y="25.5" className={styles.donutLabel}>
          {centerLabel}
        </text>
      </svg>
      <ul className={styles.donutLegend}>
        {items.map((item, i) => (
          <li key={item.label}>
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
