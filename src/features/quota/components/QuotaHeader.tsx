import { useTranslation } from 'react-i18next';
import { PageDescription } from '@/components/common/PageDescription';
import { StatStrip } from '@/components/common/StatStrip';
import { IconRefreshCw } from '@/components/ui/icons';
import { useCountUp } from '@/hooks/motion';
import styles from './QuotaHeader.module.scss';

export type QuotaHeaderProps = {
  totalCount: number;
  loadedCount: number;
  attentionCount: number;
  providerCount: number;
  refreshing: boolean;
  disableControls: boolean;
  onRefreshAll: () => void;
};

/**
 * Quota page header (title + ▍mono telemetry meta + ink pill "refresh all") plus the KPI strip.
 * The title, meta and action carry `data-reveal`, so the page's useRevealGroup animates them
 * in order (title 0ms → meta 70ms → action 140ms → tabs 210ms).
 */
export function QuotaHeader(props: QuotaHeaderProps) {
  const {
    totalCount,
    loadedCount,
    attentionCount,
    providerCount,
    refreshing,
    disableControls,
    onRefreshAll,
  } = props;
  const { t } = useTranslation();
  // Batch results land one by one, so "loaded" is the only number that counts up.
  const displayLoadedCount = useCountUp(loadedCount);

  return (
    <>
      <header className={styles.header}>
        <div className={styles.copy}>
          <h1 className={styles.title} data-reveal>
            {t('quota_management.title')}
          </h1>
          <PageDescription>{t('page_desc.quota')}</PageDescription>
          <p className={styles.meta} data-reveal>
            <span className={styles.metaTotal}>
              {t('quota_management.meta_credentials', { count: totalCount })}
            </span>
            <span className={styles.metaDot} aria-hidden="true">
              ·
            </span>
            <span className={loadedCount > 0 ? styles.metaLoaded : styles.metaMuted}>
              {t('quota_management.meta_loaded', { count: displayLoadedCount })}
            </span>
            {attentionCount > 0 && (
              <>
                <span className={styles.metaDot} aria-hidden="true">
                  ·
                </span>
                <span className={styles.metaAttention}>
                  {t('quota_management.meta_attention', { count: attentionCount })}
                </span>
              </>
            )}
          </p>
        </div>
        <div className={styles.actions} data-reveal>
          <button
            type="button"
            className={styles.primaryAction}
            onClick={onRefreshAll}
            disabled={disableControls || refreshing}
          >
            <IconRefreshCw size={14} className={refreshing ? styles.spinning : undefined} />
            {t('quota_management.refresh_all_credentials')}
          </button>
        </div>
      </header>
      <StatStrip
        items={[
          { label: t('quota_management.stat_credentials'), value: totalCount },
          {
            label: t('quota_management.stat_loaded'),
            value: displayLoadedCount,
            tone: loadedCount > 0 ? 'success' : 'muted',
          },
          {
            label: t('quota_management.stat_attention'),
            value: attentionCount,
            tone: attentionCount > 0 ? 'danger' : 'muted',
          },
          { label: t('quota_management.stat_providers'), value: providerCount },
        ]}
      />
    </>
  );
}
