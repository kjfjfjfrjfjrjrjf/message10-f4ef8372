export type QueuedTextMessage = {
  id: string;
  senderId: string;
  receiverId?: string;
  groupId?: string;
  body: string;
  queuedAt: string;
};

const STORAGE_KEY = "soratalk:pending-text-messages";
const CHANGE_EVENT = "soratalk:send-queue-changed";

function storage(): Storage | null {
  return typeof window === "undefined" ? null : window.localStorage;
}

function readAll(): QueuedTextMessage[] {
  const raw = storage()?.getItem(STORAGE_KEY);
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    return value.filter(isQueuedTextMessage);
  } catch {
    return [];
  }
}

function isQueuedTextMessage(value: unknown): value is QueuedTextMessage {
  if (!value || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  return (
    typeof item["id"] === "string" &&
    typeof item["senderId"] === "string" &&
    (typeof item["receiverId"] === "string" || typeof item["groupId"] === "string") &&
    typeof item["body"] === "string" &&
    typeof item["queuedAt"] === "string"
  );
}

function notifyChanged() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(CHANGE_EVENT));
}

function save(items: QueuedTextMessage[]) {
  storage()?.setItem(STORAGE_KEY, JSON.stringify(items));
  notifyChanged();
}

export function getQueuedTextMessages(senderId?: string, receiverId?: string, groupId?: string) {
  return readAll().filter(
    (item) =>
      (senderId === undefined || item.senderId === senderId) &&
      (receiverId === undefined || item.receiverId === receiverId) &&
      (groupId === undefined || item.groupId === groupId),
  );
}

export function enqueueTextMessage(input: Omit<QueuedTextMessage, "id" | "queuedAt">) {
  const item: QueuedTextMessage = {
    ...input,
    id: crypto.randomUUID(),
    queuedAt: new Date().toISOString(),
  };
  save([...readAll(), item]);
  return item;
}

export function removeQueuedTextMessage(id: string) {
  save(readAll().filter((item) => item.id !== id));
}

export function subscribeToSendQueue(listener: () => void) {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(CHANGE_EVENT, listener);
  return () => window.removeEventListener(CHANGE_EVENT, listener);
}

export const pendingTextMessageStorageKey = STORAGE_KEY;
