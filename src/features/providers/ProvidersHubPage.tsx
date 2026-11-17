import { useCallback, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AuthFilesPage } from '@/features/authFiles/AuthFilesPage';
import { OAuthPage } from '@/features/oauth/OAuthPage';
import { ProvidersWorkbenchPage } from '@/features/providers/ProvidersWorkbenchPage';
import {
  IconChevronDown,
  IconChevronLeft,
  IconKey,
  IconPlug,
  IconPlus,
  IconUpload,
} from '@/components/ui/icons';
import styles from './ProvidersHubPage.module.scss';

type HubMode = 'connected' | 'oauth' | 'api';

function resolveHubMode(raw: string | null): HubMode {
  if (raw === 'oauth' || raw === 'api') return raw;
  return 'connected';
}

export function ProvidersHubPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const mode = useMemo(() => resolveHubMode(searchParams.get('mode')), [searchParams]);
  const [menuOpen, setMenuOpen] = useState(false);
  const uploadActionRef = useRef<(() => void) | null>(null);
  const registerUploadAction = useCallback((handler: (() => void) | null) => {
    uploadActionRef.current = handler;
  }, []);

  const openMode = (target: Exclude<HubMode, 'connected'>) => {
    setMenuOpen(false);
    navigate(`/ai-providers?mode=${target}`);
  };

  const runUploadAction = () => {
    setMenuOpen(false);
    uploadActionRef.current?.();
  };

  if (mode === 'connected') {
    return (
      <div className={styles.hub}>
        <AuthFilesPage
          hideUploadAction
          headerExtraAction={
            <div className={styles.addWrap}>
              <button
                type="button"
                className={styles.primaryPill}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen((open) => !open)}
              >
                <IconPlus size={14} />
                {t('providers_hub.add_provider')}
                <IconChevronDown
                  size={13}
                  className={menuOpen ? styles.chevronUp : undefined}
                />
              </button>
              {menuOpen && (
                <>
                  <button
                    type="button"
                    className={styles.menuBackdrop}
                    tabIndex={-1}
                    aria-label={t('providers_hub.close_menu')}
                    onClick={() => setMenuOpen(false)}
                  />
                  <div className={styles.menu} role="menu">
                    <button
                      type="button"
                      className={styles.menuItem}
                      role="menuitem"
                      onClick={() => openMode('oauth')}
                    >
                      <IconPlug size={15} />
                      {t('providers_hub.add_oauth')}
                    </button>
                    <button
                      type="button"
                      className={styles.menuItem}
                      role="menuitem"
                      onClick={() => openMode('api')}
                    >
                      <IconKey size={15} />
                      {t('providers_hub.add_api_key')}
                    </button>
                    <div className={styles.menuDivider} />
                    <button
                      type="button"
                      className={styles.menuItem}
                      role="menuitem"
                      onClick={runUploadAction}
                    >
                      <IconUpload size={15} />
                      {t('auth_files.upload_button')}
                    </button>
                  </div>
                </>
              )}
            </div>
          }
          registerUploadAction={registerUploadAction}
        />
      </div>
    );
  }

  return (
    <div className={styles.hub}>
      <div className={styles.modeBar}>
        <button
          type="button"
          className={styles.backButton}
          onClick={() => navigate('/ai-providers')}
        >
          <IconChevronLeft size={15} />
          {t('providers_hub.back_to_connected')}
        </button>
      </div>
      {mode === 'oauth' ? <OAuthPage /> : <ProvidersWorkbenchPage />}
    </div>
  );
}
