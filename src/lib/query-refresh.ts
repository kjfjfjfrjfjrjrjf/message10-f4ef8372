import type { QueryClient, QueryKey } from "@tanstack/react-query";

/** A fixed burst window, not a debounce: continuous events cannot postpone freshness. */
export const QUERY_REFRESH_MS = 100;
/** Recounting all unread messages/groups on every event is expensive under sustained traffic. */
export const UNREAD_REFRESH_MIN_INTERVAL_MS = 1_000;
const UNREAD_QUERY_KEYS = new Set(["unread", "group-unread"]);

type PendingRefresh = {
  owners: Set<symbol>;
  timer: ReturnType<typeof setTimeout>;
};
const pendingByClient = new WeakMap<QueryClient, Map<string, PendingRefresh>>();
const lastRefreshByClient = new WeakMap<QueryClient, Map<string, number>>();

/** Coalesce matching keys even when AppShell and a conversation receive the same event. */
export function createQueryRefresh(client: QueryClient) {
  let active = true;
  const owner = Symbol("query-refresh");
  let pending = pendingByClient.get(client);
  if (!pending) {
    pending = new Map();
    pendingByClient.set(client, pending);
  }
  let lastRefresh = lastRefreshByClient.get(client);
  if (!lastRefresh) {
    lastRefresh = new Map();
    lastRefreshByClient.set(client, lastRefresh);
  }
  const entries = pending;
  const lastRun = lastRefresh;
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
      const throttled = typeof queryKey[0] === "string" && UNREAD_QUERY_KEYS.has(queryKey[0]);
      const wait = throttled
        ? Math.max(
            QUERY_REFRESH_MS,
            UNREAD_REFRESH_MIN_INTERVAL_MS - (Date.now() - (lastRun.get(key) ?? -Infinity)),
          )
        : QUERY_REFRESH_MS;
      const entry: PendingRefresh = {
        owners: new Set([owner]),
        timer: setTimeout(() => {
          entries.delete(key);
          owned.delete(key);
          if (throttled) lastRun.set(key, Date.now());
          void client.invalidateQueries({ queryKey }).catch(() => {});
        }, wait),
      };
      entries.set(key, entry);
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
