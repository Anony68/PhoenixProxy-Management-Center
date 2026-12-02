import type { ReactNode } from 'react';
import styles from './StatStrip.module.scss';

export interface StatItem {
  label: ReactNode;
  value: ReactNode;
  tone?: 'default' | 'success' | 'danger' | 'muted';
  title?: string;
}

/** Row of small KPI cards under the page header (4 across on desktop, 2 on mobile). */
export function StatStrip({ items }: { items: StatItem[] }) {
  return (
    <dl className={styles.strip}>
      {items.map((item, index) => (
        <div key={index} className={styles.stat} title={item.title}>
          <dt className={styles.label}>{item.label}</dt>
          <dd className={styles.value} data-tone={item.tone ?? 'default'}>
            {item.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
