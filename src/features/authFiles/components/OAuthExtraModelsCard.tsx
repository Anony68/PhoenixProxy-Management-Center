import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { Select } from '@/components/ui/Select';
import { Sheet } from '@/components/ui/Sheet';
import { TagSelect } from '@/components/ui/TagSelect';
import { IconLoader2 } from '@/components/ui/icons';
import { buildOAuthProviderOptions, getTypeLabel } from '@/features/authFiles/constants';
import form from '@/features/providers/sheets/forms/sharedForm.module.scss';
import { authFilesApi } from '@/services/api/authFiles';
import { useNotificationStore } from '@/stores';
import { getErrorMessage } from '@/utils/helpers';
import styles from './OAuthConfigPanels.module.scss';

interface Draft {
  provider: string;
  models: string[];
  isNew: boolean;
}

/**
 * Custom model IDs appended to a provider's built-in catalog (config `oauth.extra-models`),
 * for routing a newly released model before the bundled catalog lists it.
 */
export function OAuthExtraModelsCard({ disableControls }: { disableControls: boolean }) {
  const { t } = useTranslation();
  const { showNotification, showConfirmation } = useNotificationStore();
  const [extra, setExtra] = useState<Record<string, string[]>>({});
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setState('loading');
    try {
      setExtra(await authFilesApi.getOauthExtraModels());
      setState('ready');
    } catch {
      setState('error');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async () => {
    if (!draft?.provider) return;
    setSaving(true);
    try {
      await authFilesApi.saveOauthExtraModels(draft.provider, draft.models);
      showNotification(t('oauth_extra.saved'), 'success');
      setDraft(null);
      await load();
    } catch (err) {
      showNotification(getErrorMessage(err, t('oauth_extra.save_error')), 'error');
    } finally {
      setSaving(false);
    }
  };

  const remove = (provider: string) =>
    showConfirmation({
      title: t('oauth_extra.delete_title'),
      message: t('oauth_extra.delete_message', { provider: getTypeLabel(t, provider) }),
      variant: 'danger',
      confirmText: t('oauth_extra.delete'),
      onConfirm: async () => {
        try {
          await authFilesApi.saveOauthExtraModels(provider, []);
          await load();
        } catch (err) {
          showNotification(getErrorMessage(err, t('oauth_extra.save_error')), 'error');
        }
      },
    });

  const providerOptions = buildOAuthProviderOptions(Object.keys(extra)).map((p) => ({
    value: p,
    label: getTypeLabel(t, p),
  }));

  return (
    <section className={styles.panel}>
      <header className={styles.panelHead}>
        <h3 className={styles.panelTitle}>{t('oauth_extra.title')}</h3>
        <div className={styles.panelExtra}>
          <Button
            size="sm"
            onClick={() => setDraft({ provider: '', models: [], isNew: true })}
            disabled={disableControls || state !== 'ready'}
          >
            {t('oauth_extra.add')}
          </Button>
        </div>
      </header>
      <div className={styles.panelBody}>
        {state === 'loading' ? (
          <EmptyState title={t('common.loading')} />
        ) : state === 'error' ? (
          <EmptyState
            title={t('notification.refresh_failed')}
            action={
              <Button variant="secondary" size="sm" onClick={() => void load()}>
                {t('common.refresh')}
              </Button>
            }
          />
        ) : Object.keys(extra).length === 0 ? (
          <EmptyState title={t('oauth_extra.empty')} description={t('oauth_extra.hint')} />
        ) : (
          <div className={styles.list}>
            {Object.entries(extra).map(([provider, models]) => (
              <div key={provider} className={styles.item}>
                <div className={styles.itemInfo}>
                  <div className={styles.itemProvider}>{getTypeLabel(t, provider)}</div>
                  <div className={styles.itemCount} title={models.join(', ')}>
                    {models.join(', ')}
                  </div>
                </div>
                <div className={styles.itemActions}>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={disableControls}
                    onClick={() => setDraft({ provider, models: [...models], isNew: false })}
                  >
                    {t('common.edit')}
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    disabled={disableControls}
                    onClick={() => remove(provider)}
                  >
                    {t('oauth_extra.delete')}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <Sheet
        open={draft !== null}
        onClose={() => setDraft(null)}
        closeDisabled={saving}
        size="md"
        eyebrow={t('oauth_extra.title')}
        title={draft?.isNew ? t('oauth_extra.add') : t('oauth_extra.edit')}
        footer={
          <>
            <button
              type="button"
              className={`${form.footerBtn} ${form.footerBtnGhost}`}
              onClick={() => setDraft(null)}
              disabled={saving}
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              className={`${form.footerBtn} ${form.footerBtnPrimary}`}
              onClick={() => void save()}
              disabled={saving || !draft?.provider}
            >
              {saving ? <IconLoader2 size={14} /> : null}
              {t('common.save')}
            </button>
          </>
        }
      >
        {draft && (
          <div className={form.form}>
            <p className={form.sectionDesc}>{t('oauth_extra.hint')}</p>
            <div className={form.field}>
              <label className={form.label}>{t('oauth_extra.provider')}</label>
              <Select
                value={draft.provider}
                options={providerOptions}
                onChange={(provider) =>
                  setDraft({ ...draft, provider, models: extra[provider] ?? draft.models })
                }
                placeholder={t('oauth_extra.provider_placeholder')}
                disabled={!draft.isNew}
              />
            </div>
            <div className={form.field}>
              <label className={form.label}>
                {t('oauth_extra.models')}
                <span className={form.labelHint}> · {t('oauth_extra.models_hint')}</span>
              </label>
              <TagSelect
                value={draft.models}
                onChange={(models) => setDraft({ ...draft, models })}
                options={[]}
                placeholder={t('oauth_extra.models_placeholder')}
                ariaLabel={t('oauth_extra.models')}
              />
            </div>
          </div>
        )}
      </Sheet>
    </section>
  );
}
