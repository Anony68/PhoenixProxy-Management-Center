export interface QuickStartStatus {
  hasManagementAccess: boolean;
  hasProviderCredential: boolean;
  hasClientApiKey: boolean;
}

export interface ChecklistItem {
  id: string;
  labelKey: string;
  done: boolean;
  href: string;
}

export function isQuickStartComplete(status: QuickStartStatus): boolean {
  return status.hasManagementAccess && status.hasProviderCredential && status.hasClientApiKey;
}

export function buildChecklist(
  status: QuickStartStatus,
  opts?: { includeDone?: boolean }
): ChecklistItem[] {
  const items: ChecklistItem[] = [
    {
      id: 'management_access',
      labelKey: 'quick_start.item.management_access',
      done: status.hasManagementAccess,
      href: '/config',
    },
    {
      id: 'provider_credential',
      labelKey: 'quick_start.item.provider_credential',
      done: status.hasProviderCredential,
      href: '/auth-files',
    },
    {
      id: 'client_api_key',
      labelKey: 'quick_start.item.client_api_key',
      done: status.hasClientApiKey,
      href: '/config',
    },
  ];

  if (opts?.includeDone) {
    return items;
  }
  return items.filter((item) => !item.done);
}
