import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { IconRefreshCw } from '@/components/ui/icons';
import { useNow } from '@/hooks/useNow';
import type { ServerQuotaEntry } from '@/stores/useServerQuotaStore';
import { QuotaMeter } from '@/features/quota/components/QuotaMeter';
import { QuotaResetLabel } from '@/features/quota/components/QuotaResetLabel';
import type { QuotaClassMap } from '@/features/quota/types';
import { buildResetDisplay, formatRelativeInstant } from '@/utils/quota';

interface ServerQuotaViewProps {
  entry: ServerQuotaEntry;
  classes: QuotaClassMap;
  actionsClassName: string;
  buttonClassName: string;
  metaClassName: string;
  refreshing: boolean;
  canRefresh: boolean;
  onRefresh: () => void;
}

/** Quota windows read from the server's quota history, with the time they were last checked. */
export function ServerQuotaView({
  entry,
  classes,
  actionsClassName,
  buttonClassName,
  metaClassName,
  refreshing,
  canRefresh,
  onRefresh,
}: ServerQuotaViewProps) {
  const { t, i18n } = useTranslation();
  const now = useNow();
  const locale = i18n.resolvedLanguage;

  return (
    <>
      {entry.windows.map((window, index) => {
        const reset = buildResetDisplay(null, window.reset_at_ms || null, now, locale);
        return (
          <div key={window.label} className={classes.quotaRow}>
            <div className={classes.quotaRowHeader}>
              <span className={classes.quotaModel}>{window.label}</span>
              <div className={classes.quotaMeta}>
                <span className={classes.quotaPercent}>
                  {window.remaining_count != null
                    ? t('auth_files.quota_uses_left', { count: window.remaining_count })
                    : `${Math.round(window.remaining)}%`}
                </span>
                {reset && <QuotaResetLabel display={reset} classes={classes} />}
              </div>
            </div>
            <QuotaMeter percent={window.remaining} classes={classes} index={index} />
          </div>
        );
      })}
      <div className={actionsClassName}>
        <span
          className={metaClassName}
          title={entry.error ? `${t('auth_files.quota_server_error')}: ${entry.error}` : undefined}
        >
          {entry.error && '⚠ '}
          {t('auth_files.quota_checked', {
            time: formatRelativeInstant(entry.fetched_at_ms, now, locale),
          })}
        </span>
        <Button
          type="button"
          variant="secondary"
          size="xs"
          className={buttonClassName}
          onClick={onRefresh}
          disabled={!canRefresh || refreshing}
          loading={refreshing}
          title={t('auth_files.quota_refresh_hint')}
        >
          {!refreshing && <IconRefreshCw size={12} />}
          {t('auth_files.quota_refresh_single')}
        </Button>
      </div>
    </>
  );
}
