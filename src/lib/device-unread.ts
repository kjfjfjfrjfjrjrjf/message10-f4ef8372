export type DeviceUnreadConversationType = "friend" | "group";

export type DeviceUnreadConversation = {
  conversationType: DeviceUnreadConversationType;
  conversationId: string;
  markedAt: string;
};

const STORAGE_KEY = "soratalk:device-unread";
const CHANGE_EVENT = "soratalk:device-unread-changed";

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

function isConversationType(value: unknown): value is DeviceUnreadConversationType {
  return value === "friend" || value === "group";
}

function isDeviceUnreadConversation(value: unknown): value is DeviceUnreadConversation {
  if (!value || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  return (
    isConversationType(item["conversationType"]) &&
    typeof item["conversationId"] === "string" &&
    typeof item["markedAt"] === "string"
  );
}

function readUsers(): Record<string, unknown> {
  let raw: string | null | undefined;
  try {
    raw = storage()?.getItem(STORAGE_KEY);
  } catch {
    return {};
  }
  if (!raw) return {};
  try {
    const value: unknown = JSON.parse(raw);
    return value !== null && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function readUser(userId: string): DeviceUnreadConversation[] {
  const value = readUsers()[userId];
  if (!Array.isArray(value)) return [];
  return value.filter(isDeviceUnreadConversation);
}

function saveUser(userId: string, conversations: DeviceUnreadConversation[]) {
  const users = readUsers();
  // Replace only this user's list so a write never discards other users' state.
  try {
    storage()?.setItem(STORAGE_KEY, JSON.stringify({ ...users, [userId]: conversations }));
  } catch {
    // Storage can be disabled or full; keep the app usable without persisting the mark.
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function listDeviceUnread(userId: string): DeviceUnreadConversation[] {
  return readUser(userId);
}

export function markDeviceUnread(
  userId: string,
  conversationType: DeviceUnreadConversationType,
  conversationId: string,
  markedAt = new Date().toISOString(),
) {
  const current = readUser(userId);
  const next = current.filter(
    (item) => item.conversationType !== conversationType || item.conversationId !== conversationId,
  );
  next.push({ conversationType, conversationId, markedAt });
  saveUser(userId, next);
}

export function clearDeviceUnread(
  userId: string,
  conversationType: DeviceUnreadConversationType,
  conversationId: string,
) {
  const next = readUser(userId).filter(
    (item) => item.conversationType !== conversationType || item.conversationId !== conversationId,
  );
  saveUser(userId, next);
}

export function subscribeToDeviceUnread(listener: () => void) {
  if (typeof window === "undefined") return () => {};
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY || event.key === null) listener();
  };
  window.addEventListener(CHANGE_EVENT, listener);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(CHANGE_EVENT, listener);
    window.removeEventListener("storage", onStorage);
  };
}

export const deviceUnreadStorageKey = STORAGE_KEY;
