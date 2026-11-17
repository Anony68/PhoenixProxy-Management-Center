/**
 * Server-side quota per credential: the newest readings stored in the quota history DB,
 * refreshed by the backend poller. Shared by every provider card so one page load costs one request.
 */

import { create } from 'zustand';
import { quotaLatestApi, type QuotaLatest } from '@/services/api/quotaHistory';

export type ServerQuotaEntry = QuotaLatest['credentials'][number];

// Older builds cached quota in the browser; quota now comes from the server only.
try {
  localStorage.removeItem('quota-cache-v1');
} catch {
  // Storage can be unavailable (private mode); nothing to clean then.
}

// Reuse a response this long before asking the server again.
const RELOAD_AFTER_MS = 60_000;

interface ServerQuotaState {
  byName: Record<string, ServerQuotaEntry>;
  providers: string[];
  loadedAt: number;
  pending: Promise<void> | null;
  refreshing: Record<string, boolean>;
  load: (force?: boolean) => Promise<void>;
  refresh: (name: string) => Promise<void>;
}

const toState = (data: QuotaLatest) => ({
  byName: Object.fromEntries(data.credentials.map((c) => [c.name, c])),
  providers: data.providers ?? [],
  loadedAt: Date.now(),
});

export const useServerQuotaStore = create<ServerQuotaState>((set, get) => ({
  byName: {},
  providers: [],
  loadedAt: 0,
  pending: null,
  refreshing: {},
  load: (force = false) => {
    const { pending, loadedAt } = get();
    if (pending) return pending;
    if (!force && Date.now() - loadedAt < RELOAD_AFTER_MS) return Promise.resolve();
    const request = quotaLatestApi
      .get()
      .then((data) => set(toState(data)))
      .catch(() => undefined)
      .finally(() => set({ pending: null }));
    set({ pending: request });
    return request;
  },
  refresh: async (name) => {
    set((s) => ({ refreshing: { ...s.refreshing, [name]: true } }));
    try {
      set(toState(await quotaLatestApi.refresh(name)));
    } finally {
      set((s) => {
        const next = { ...s.refreshing };
        delete next[name];
        return { refreshing: next };
      });
    }
  },
}));
