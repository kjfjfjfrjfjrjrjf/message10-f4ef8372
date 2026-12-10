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
