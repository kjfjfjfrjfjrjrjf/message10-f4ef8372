import { supabase } from "@/integrations/supabase/client";

/** Realtime liveness is cheap; durable reads are driven only by read/data events. */
export const READ_PULSE_MS = 1000;
const READ_DB_SYNC_MS = 1000;
const MAX_RETRY_MS = 30_000;
const READ_CHANGE_PULSE_MS = 100;
const MAX_SEEN_MESSAGES = 2048;
const MAX_PEERS = 128;

/** Update activity even when the read RPC finds no new receipt rows to change. */
export async function markReadAndTouchLastSeen(
  kind: "friend" | "group",
  targetId: string,
): Promise<void> {
  const { error: readError } =
    kind === "friend"
      ? await supabase.rpc("mark_read", { friend: targetId })
      : await supabase.rpc("mark_group_read", { g: targetId });
  if (readError) throw readError;

  // The SQL read functions only update user_activity when a receipt row changes.
  // touch_last_seen applies its existing write throttle, so reopening an already-read
  // conversation still refreshes activity without adding a migration or a DB write burst.
  const { error: activityError } = await supabase.rpc("touch_last_seen");
  if (activityError) throw activityError;
}

type ReadPulseOptions = {
  channelName: string;
  event: string;
  /** Must reject on RPC errors so the dirty read can be retried. */
  markRead: () => Promise<void>;
  onPeerPulse?: () => void;
};

export type ReadPulse = {
  /** Message IDs deduplicate history refetches and overlapping realtime inserts. */
  notifyDataChange: (messageIds?: readonly string[]) => void;
  stop: () => void;
};

export function startReadPulse({
  channelName,
  event,
  markRead,
  onPeerPulse,
}: ReadPulseOptions): ReadPulse {
  let active = true;
  let subscribed = false;
  let dirty = true;
  let pendingDbSync = false;
  let lastDbSync = -Infinity;
  let lastReadAt = 0;
  let retryAt = -Infinity;
  let retryMs = READ_DB_SYNC_MS;
  let delayedSync: ReturnType<typeof setTimeout> | undefined;
  let delayedPulse: ReturnType<typeof setTimeout> | undefined;
  let lastPulseSent = -Infinity;
  let wasVisible = document.visibilityState === "visible";
  const sender = crypto.randomUUID();
  const seenMessages = new Set<string>();
  const peerReads = new Map<string, number>();
  const visible = () => active && document.visibilityState === "visible";

  const channel = supabase
    .channel(channelName, { config: { broadcast: { self: false } } })
    .on("broadcast", { event }, ({ payload }) => {
      if (!visible()) return;
      const at = payload?.at;
      if (typeof at !== "number" || !Number.isFinite(at) || at <= 0) return;
      const from = typeof payload?.from === "string" ? payload.from : "legacy";
      if (at <= (peerReads.get(from) ?? 0)) return;
      peerReads.delete(from);
      peerReads.set(from, at);
      if (peerReads.size > MAX_PEERS) peerReads.delete(peerReads.keys().next().value!);
      onPeerPulse?.();
    });

  const pulse = () => {
    // Supabase otherwise falls back to an HTTP broadcast before joining the socket.
    if (!visible() || !subscribed || !lastReadAt) return;
    const wait = READ_CHANGE_PULSE_MS - (Date.now() - lastPulseSent);
    if (wait > 0) {
      if (delayedPulse === undefined)
        delayedPulse = setTimeout(() => {
          delayedPulse = undefined;
          pulse();
        }, wait);
      return;
    }
    lastPulseSent = Date.now();
    // Heartbeats reuse the last *durable* read time, not a fresh timestamp that
    // would make every peer refetch identical receipts once a second.
    void channel
      .send({ type: "broadcast", event, payload: { at: lastReadAt, from: sender } })
      .catch(() => {});
  };

  const syncDatabase = () => {
    if (!visible() || !dirty || pendingDbSync) return;
    const wait = Math.max(lastDbSync + READ_DB_SYNC_MS, retryAt) - Date.now();
    if (wait > 0) {
      if (delayedSync === undefined)
        delayedSync = setTimeout(() => {
          delayedSync = undefined;
          syncDatabase();
        }, wait);
      return;
    }
    dirty = false;
    pendingDbSync = true;
    lastDbSync = Date.now();
    void Promise.resolve()
      .then(() => {
        if (!visible()) {
          dirty = true;
          return false;
        }
        return markRead().then(() => true);
      })
      .then((synced) => {
        if (!synced) return;
        retryAt = -Infinity;
        retryMs = READ_DB_SYNC_MS;
        lastReadAt = Math.max(Date.now(), lastReadAt + 1);
        pulse();
      })
      .catch(() => {
        // Keep the read dirty until it has actually reached the database.
        dirty = true;
        retryAt = Date.now() + retryMs;
        retryMs = Math.min(retryMs * 2, MAX_RETRY_MS);
      })
      .finally(() => {
        pendingDbSync = false;
        syncDatabase();
      });
  };

  const notifyDataChange = (messageIds?: readonly string[]) => {
    if (!active) return;
    if (messageIds) {
      let changed = false;
      for (const id of messageIds) {
        if (seenMessages.has(id)) continue;
        changed = true;
        seenMessages.add(id);
        if (seenMessages.size > MAX_SEEN_MESSAGES)
          seenMessages.delete(seenMessages.values().next().value!);
      }
      if (!changed) return;
    }
    dirty = true;
    pulse();
    syncDatabase();
  };

  const onVisibility = () => {
    const isVisible = document.visibilityState === "visible";
    if (isVisible === wasVisible) return;
    wasVisible = isVisible;
    if (!visible()) {
      if (delayedSync !== undefined) clearTimeout(delayedSync);
      if (delayedPulse !== undefined) clearTimeout(delayedPulse);
      delayedSync = undefined;
      delayedPulse = undefined;
      return;
    }
    // Reconcile messages that could have arrived while the tab was hidden.
    notifyDataChange();
  };
  document.addEventListener("visibilitychange", onVisibility);
  channel.subscribe((status) => {
    subscribed = active && status === "SUBSCRIBED";
    if (subscribed) pulse();
  });
  syncDatabase();
  const timer = setInterval(pulse, READ_PULSE_MS);

  return {
    notifyDataChange,
    stop: () => {
      if (!active) return;
      active = false;
      subscribed = false;
      clearInterval(timer);
      if (delayedSync !== undefined) clearTimeout(delayedSync);
      if (delayedPulse !== undefined) clearTimeout(delayedPulse);
      document.removeEventListener("visibilitychange", onVisibility);
      void supabase.removeChannel(channel);
    },
  };
}
