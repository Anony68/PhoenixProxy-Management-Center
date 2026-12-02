import type { ReactNode } from 'react';
import styles from './PageSection.module.scss';

export interface PageSectionProps {
  title: ReactNode;
  description?: ReactNode;
  /** Small right-aligned summary, e.g. "12 keys". */
  meta?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}

/** Content card with a title row; the body holds the page's list, table or form. */
export function PageSection({ title, description, meta, actions, children }: PageSectionProps) {
  return (
    <section className={styles.section}>
      <header className={styles.head}>
        <div className={styles.copy}>
          <h2 className={styles.title}>{title}</h2>
          {description && <p className={styles.description}>{description}</p>}
        </div>
        {(meta || actions) && (
          <div className={styles.side}>
            {meta && <span className={styles.meta}>{meta}</span>}
            {actions}
          </div>
        )}
      </header>
      <div className={styles.body}>{children}</div>
    </section>
  );
}
