export type NotificationKind = "message" | "group_message" | "call" | "friend_request";

export type NotificationHistoryItem = {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  url: string;
  createdAt: string;
  read: boolean;
};

const STORAGE_PREFIX = "soratalk:notification-history";
const CHANGE_EVENT = "soratalk:notification-history-changed";
// Keep a long list so an old message is not announced twice just because its
// history entry was dropped. This is still small for localStorage.
const MAX_ITEMS = 1000;

function storage(): Storage | null {
  return typeof window === "undefined" ? null : window.localStorage;
}

export function notificationHistoryStorageKey(userId: string): string {
  if (!userId) throw new Error("A signed-in user ID is required for notification history");
  return `${STORAGE_PREFIX}:${encodeURIComponent(userId)}`;
}

function isItem(value: unknown): value is NotificationHistoryItem {
  if (!value || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  return (
    typeof item["id"] === "string" &&
    typeof item["kind"] === "string" &&
    typeof item["title"] === "string" &&
    typeof item["body"] === "string" &&
    typeof item["url"] === "string" &&
    typeof item["createdAt"] === "string" &&
    typeof item["read"] === "boolean"
  );
}

function readAll(userId: string): NotificationHistoryItem[] {
  let raw: string | null = null;
  try {
    raw = storage()?.getItem(notificationHistoryStorageKey(userId)) ?? null;
  } catch {
    return [];
  }
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? value.filter(isItem) : [];
  } catch {
    return [];
  }
}

function notifyChanged() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(CHANGE_EVENT));
}

function save(userId: string, items: NotificationHistoryItem[]) {
  try {
    storage()?.setItem(
      notificationHistoryStorageKey(userId),
      JSON.stringify(items.slice(0, MAX_ITEMS)),
    );
  } catch {
    // Notification history is best effort; the app must remain usable if storage is blocked.
  }
  notifyChanged();
}

export function getNotificationHistory(userId: string) {
  return readAll(userId);
}

export function getUnreadNotificationCount(userId: string) {
  return readAll(userId).filter((item) => !item.read).length;
}

export function addNotificationHistory(
  userId: string,
  input: Omit<NotificationHistoryItem, "createdAt" | "read">,
) {
  const current = readAll(userId);
  if (current.some((item) => item.id === input.id)) return;
  save(userId, [{ ...input, createdAt: new Date().toISOString(), read: false }, ...current]);
}

export function markNotificationHistoryRead(userId: string, id: string) {
  save(
    userId,
    readAll(userId).map((item) => (item.id === id ? { ...item, read: true } : item)),
  );
}

export function markAllNotificationsRead(userId: string) {
  save(
    userId,
    readAll(userId).map((item) => ({ ...item, read: true })),
  );
}

export function clearNotificationHistory(userId: string) {
  try {
    storage()?.removeItem(notificationHistoryStorageKey(userId));
  } catch {
    // Clearing is best effort when browser storage is unavailable.
  }
  notifyChanged();
}

export function subscribeToNotificationHistory(listener: () => void) {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(CHANGE_EVENT, listener);
  return () => window.removeEventListener(CHANGE_EVENT, listener);
}
