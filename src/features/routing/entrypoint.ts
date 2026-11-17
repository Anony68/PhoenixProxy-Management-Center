import { detectApiBaseFromLocation, normalizeApiBase } from '@/utils/connection';

export function buildComboEntrypointUrl(apiBase: string): string {
  const base = normalizeApiBase(apiBase) || detectApiBaseFromLocation();
  return `${base}/v1`;
}

export async function checkComboEntrypoint(
  entrypointUrl: string,
  fetcher: typeof fetch = fetch
): Promise<number | null> {
  try {
    const response = await fetcher(`${entrypointUrl}/models`, {
      headers: { Accept: 'application/json' },
    });
    return response.status;
  } catch {
    return null;
  }
}
