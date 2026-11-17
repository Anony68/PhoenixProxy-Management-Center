/**
 * Page header status line in the AI Providers style: "▍6 credentials · 4 active".
 * Carries `data-reveal` so the page header's useRevealGroup animates it after the title.
 */

import { Fragment } from 'react';
import styles from './PageMeta.module.scss';

export interface PageMetaItem {
  text: string;
  tone?: 'total' | 'active' | 'muted' | 'problem';
}

export function PageMeta({ items }: { items: PageMetaItem[] }) {
  return (
    <p className={styles.meta} data-reveal>
      {items.map((item, index) => (
        <Fragment key={index}>
          {index > 0 && (
            <span className={styles.dot} aria-hidden="true">
              ·
            </span>
          )}
          <span className={styles[item.tone ?? 'total']}>{item.text}</span>
        </Fragment>
      ))}
    </p>
  );
}
