import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useNotificationStore } from '@/stores';
import { useServerQuotaStore } from '@/stores/useServerQuotaStore';
import { getErrorMessage } from '@/utils/helpers';
import type { AuthFileItem } from '@/types';
import { bindQuotaClasses } from '@/features/quota/types';
import { ServerQuotaView } from './ServerQuotaView';
import styles from './AuthFileQuota.module.scss';

const compactQuotaClasses = bindQuotaClasses(styles, 'AuthFileQuota.module.scss');

/** Quota for providers the backend polls but the WebUI has no browser adapter for (e.g. Cursor). */
export function ServerOnlyQuotaSection({
  file,
  disableControls,
}: {
  file: AuthFileItem;
  disableControls: boolean;
}) {
  const { t } = useTranslation();
  const showNotification = useNotificationStore((state) => state.showNotification);
  const entry = useServerQuotaStore((state) => state.byName[file.name]);
  const refreshing = useServerQuotaStore((state) => Boolean(state.refreshing[file.name]));
  const refresh = useServerQuotaStore((state) => state.refresh);
  const onRefresh = useCallback(() => {
    refresh(file.name).catch((err: unknown) =>
      showNotification(getErrorMessage(err, t('notification.refresh_failed')), 'error')
    );
  }, [file.name, refresh, showNotification, t]);

  const canRefresh = !disableControls && !file.disabled;
  return (
    <div className={styles.quotaSection}>
      {entry ? (
        <ServerQuotaView
          entry={entry}
          classes={compactQuotaClasses}
          actionsClassName={styles.quotaCardActions}
          buttonClassName={styles.quotaResetCreditButton}
          metaClassName={styles.quotaCheckedAt}
          refreshing={refreshing}
          canRefresh={canRefresh}
          onRefresh={onRefresh}
        />
      ) : (
        <button
          type="button"
          className={`${styles.quotaMessage} ${styles.quotaMessageAction}`}
          onClick={onRefresh}
          disabled={!canRefresh || refreshing}
        >
          {t('auth_files.quota_refresh_single')}
        </button>
      )}
    </div>
  );
}
