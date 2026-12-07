import type { QueryClient, QueryKey } from "@tanstack/react-query";

/** A fixed burst window, not a debounce: continuous events cannot postpone freshness. */
export const QUERY_REFRESH_MS = 100;

type PendingRefresh = {
  owners: Set<symbol>;
  timer: ReturnType<typeof setTimeout>;
};
const pendingByClient = new WeakMap<QueryClient, Map<string, PendingRefresh>>();

/** Coalesce matching keys even when AppShell and a conversation receive the same event. */
export function createQueryRefresh(client: QueryClient) {
  let active = true;
  const owner = Symbol("query-refresh");
  let pending = pendingByClient.get(client);
  if (!pending) {
    pending = new Map();
    pendingByClient.set(client, pending);
  }
  const entries = pending;
  const owned = new Set<string>();

  return {
    invalidate(queryKey: QueryKey) {
      if (!active) return;
      const key = JSON.stringify(queryKey);
      owned.add(key);
      const existing = entries.get(key);
      if (existing) {
        existing.owners.add(owner);
        return;
      }
      entries.set(key, {
        owners: new Set([owner]),
        timer: setTimeout(() => {
          entries.delete(key);
          owned.delete(key);
          void client.invalidateQueries({ queryKey }).catch(() => {});
        }, QUERY_REFRESH_MS),
      });
    },
    dispose() {
      if (!active) return;
      active = false;
      for (const key of owned) {
        const entry = entries.get(key);
        if (!entry) continue;
        entry.owners.delete(owner);
        if (!entry.owners.size) {
          clearTimeout(entry.timer);
          entries.delete(key);
        }
      }
      owned.clear();
    },
  };
}
