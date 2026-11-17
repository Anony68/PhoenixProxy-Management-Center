import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { configApi } from '@/services/api/config';
import { authFilesApi } from '@/services/api/authFiles';
import { apiKeysApi } from '@/services/api/apiKeys';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { Card } from '@/components/ui/Card';
import {
  buildChecklist,
  isQuickStartComplete,
  type QuickStartStatus,
} from './checklist';

async function probeQuickStartStatus(): Promise<QuickStartStatus> {
  let hasManagementAccess = false;
  try {
    await configApi.getConfig();
    hasManagementAccess = true;
  } catch {
    hasManagementAccess = false;
  }

  let hasProviderCredential = false;
  try {
    const response = await authFilesApi.list();
    hasProviderCredential = Array.isArray(response?.files) && response.files.length > 0;
  } catch {
    hasProviderCredential = false;
  }

  let hasClientApiKey = false;
  try {
    const keys = await apiKeysApi.list();
    hasClientApiKey = Array.isArray(keys) && keys.length > 0;
  } catch {
    hasClientApiKey = false;
  }

  return { hasManagementAccess, hasProviderCredential, hasClientApiKey };
}

export function QuickStartPage() {
  const { t } = useTranslation();
  const [status, setStatus] = useState<QuickStartStatus | null>(null);

  useEffect(() => {
    let active = true;
    void probeQuickStartStatus().then((result) => {
      if (active) setStatus(result);
    });
    return () => {
      active = false;
    };
  }, []);

  if (status === null) {
    return (
      <div className="quick-start-page quick-start-page--loading">
        <LoadingSpinner />
      </div>
    );
  }

  if (isQuickStartComplete(status)) {
    return <Navigate to="/" replace />;
  }

  const items = buildChecklist(status, { includeDone: false });

  return (
    <div className="quick-start-page">
      <Card title={t('quick_start.title')}>
        <p className="quick-start-page__intro">{t('quick_start.description')}</p>
        <ul className="quick-start-page__list">
          {items.map((item) => (
            <li key={item.id} className="quick-start-page__item">
              <Link to={item.href}>{t(item.labelKey)}</Link>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
