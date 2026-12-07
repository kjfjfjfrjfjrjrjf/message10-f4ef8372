import { supabase } from "@/integrations/supabase/client";

/**
 * Read receipts feel instant without hammering Postgres:
 * - Realtime pulse: every 100ms while the conversation is visible.
 * - Database sync: at most once per second, coalescing duplicate mark calls.
 *
 * The RPCs are idempotent, but sending them ten times per second would waste
 * connections and can trigger provider rate limits. Realtime is the fast path;
 * the database remains the durable source of truth.
 */
export const READ_PULSE_MS = 100;
const READ_DB_SYNC_MS = 1000;

type ReadPulseOptions = {
  channelName: string;
  event: string;
  markRead: () => Promise<void>;
  onPeerPulse?: () => void;
};

export function startReadPulse({ channelName, event, markRead, onPeerPulse }: ReadPulseOptions) {
  let active = true;
  let lastDbSync = 0;
  let pendingDbSync: Promise<void> | null = null;
  let delayedSync: ReturnType<typeof setTimeout> | undefined;

  const channel = supabase
    .channel(channelName, { config: { broadcast: { self: false } } })
    .on("broadcast", { event }, () => onPeerPulse?.())
    .subscribe();

  const syncDatabase = () => {
    if (!active || document.visibilityState !== "visible") return;
    const now = Date.now();
    const wait = READ_DB_SYNC_MS - (now - lastDbSync);
    if (wait > 0) {
      if (!delayedSync)
        delayedSync = setTimeout(() => {
          delayedSync = undefined;
          syncDatabase();
        }, wait);
      return;
    }
    if (pendingDbSync) return;
    lastDbSync = now;
    pendingDbSync = markRead()
      .catch(() => {})
      .finally(() => {
        pendingDbSync = null;
      });
  };

  const pulse = () => {
    if (!active || document.visibilityState !== "visible") return;
    void channel.send({ type: "broadcast", event, payload: { at: Date.now() } });
    syncDatabase();
  };

  const onVisibility = () => {
    if (document.visibilityState === "visible") pulse();
  };
  document.addEventListener("visibilitychange", onVisibility);
  pulse();
  const timer = setInterval(pulse, READ_PULSE_MS);

  return () => {
    active = false;
    clearInterval(timer);
    if (delayedSync) clearTimeout(delayedSync);
    document.removeEventListener("visibilitychange", onVisibility);
    void supabase.removeChannel(channel);
  };
}
