import type { ReactNode } from 'react';
import styles from './PageDescription.module.scss';

/** One-line page summary under the page title; `data-reveal` joins the header animation. */
export function PageDescription({ children }: { children: ReactNode }) {
  return (
    <p className={styles.description} data-reveal>
      {children}
    </p>
  );
}
