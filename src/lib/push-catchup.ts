/**
 * Remembers how far the app already told the user about new messages, so a device
 * that missed push notifications can catch up once it comes back online.
 */
const STORAGE_PREFIX = "soratalk:notified-cursor";

export function notifiedCursorKey(userId: string): string {
  if (!userId) throw new Error("A signed-in user ID is required for the notification cursor");
  return `${STORAGE_PREFIX}:${encodeURIComponent(userId)}`;
}

export function readNotifiedCursor(userId: string, store?: Storage): string | null {
  try {
    return (store ?? window.localStorage).getItem(notifiedCursorKey(userId));
  } catch {
    return null;
  }
}

export function writeNotifiedCursor(userId: string, at = new Date(), store?: Storage) {
  try {
    (store ?? window.localStorage).setItem(notifiedCursorKey(userId), at.toISOString());
  } catch {
    // Storage can be full or disabled; catching up again later is harmless.
  }
}

/** A group message is unread only when it came after the group was last read. */
export function isGroupMessageUnread(createdAt: string, lastReadAt: string | null): boolean {
  if (!lastReadAt) return true;
  const created = new Date(createdAt).getTime();
  const read = new Date(lastReadAt).getTime();
  if (!Number.isFinite(created)) return false;
  if (!Number.isFinite(read)) return true;
  return created > read;
}

/**
 * The newest timestamp among the fetched messages. The next catch-up starts there,
 * so a message is never announced twice and none are skipped.
 */
export function newestCursor(messages: { created_at: string }[]): string | null {
  let newest: number | null = null;
  for (const message of messages) {
    const at = new Date(message.created_at).getTime();
    if (Number.isFinite(at) && (newest === null || at > newest)) newest = at;
  }
  return newest === null ? null : new Date(newest).toISOString();
}
