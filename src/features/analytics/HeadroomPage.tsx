import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { IconRefreshCw } from '@/components/ui/icons';
import { useRevealGroup } from '@/hooks/motion';
import { RANGES, dayKeys, type RangeId } from './format';
import { HeadroomSection } from './HeadroomSection';
import styles from './AnalyticsPage.module.scss';

/** Headroom compression stats on their own page (sidebar: Observe → Headroom). */
export function HeadroomPage() {
  const { t } = useTranslation();
  const revealRef = useRevealGroup<HTMLDivElement>();
  const [range, setRange] = useState<RangeId>('7d');
  const [reloadKey, setReloadKey] = useState(0);
  const days = RANGES.find((r) => r.id === range)?.days ?? 7;

  return (
    <div className={styles.page} ref={revealRef}>
      <header className={styles.pageHeader}>
        <div>
          <h1 className={styles.pageTitle} data-reveal>
            {t('analytics.headroom.title')}
          </h1>
          <p className={styles.pageDescription} data-reveal>
            {t('analytics.headroom.description')}
          </p>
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
          <Button size="sm" variant="secondary" onClick={() => setReloadKey((k) => k + 1)}>
            <IconRefreshCw size={14} />
            {t('analytics.refresh')}
          </Button>
        </div>
      </header>
      <div className={styles.body}>
        <HeadroomSection days={days} labels={dayKeys(days)} reloadKey={reloadKey} />
      </div>
    </div>
  );
}
