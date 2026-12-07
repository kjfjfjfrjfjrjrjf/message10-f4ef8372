export const FRIEND_LIST_STORAGE_PREFIX = "soratalk-friend-lists:v1:";
export const MAX_FRIEND_LISTS = 50;
export const MAX_FRIEND_LIST_NAME_LENGTH = 60;
export const MAX_FRIENDS_PER_LIST = 500;

export type FriendList = {
  id: string;
  name: string;
  friendIds: string[];
};

export type FriendListFriend = { id: string };

let fallbackIdCounter = 0;

/** IDs are identifiers only (never credentials); prefer platform cryptographic UUIDs. */
export function createFriendListId(): string {
  try {
    const cryptoApi = globalThis.crypto;
    if (typeof cryptoApi?.randomUUID === "function") return `fl_${cryptoApi.randomUUID()}`;
    if (typeof cryptoApi?.getRandomValues === "function") {
      const bytes = new Uint8Array(16);
      cryptoApi.getRandomValues(bytes);
      return `fl_${Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
    }
  } catch {
    // Some privacy modes expose crypto but make its methods throw.
  }

  fallbackIdCounter = (fallbackIdCounter + 1) % Number.MAX_SAFE_INTEGER;
  const entropy = Math.floor(Math.random() * Number.MAX_SAFE_INTEGER).toString(36);
  return `fl_${Date.now().toString(36)}_${fallbackIdCounter.toString(36)}_${entropy}`;
}

export function normalizeFriendListName(name: string): string | null {
  if (typeof name !== "string") return null;
  const trimmed = name.trim();
  if (!trimmed || trimmed.length > MAX_FRIEND_LIST_NAME_LENGTH) return null;
  return trimmed;
}

function storageKey(userId: string): string | null {
  if (typeof userId !== "string" || userId.length === 0) return null;
  // UTF-16 hex encoding works even for unusual strings that encodeURIComponent rejects.
  const token = Array.from({ length: userId.length }, (_, index) =>
    userId.charCodeAt(index).toString(16).padStart(4, "0"),
  ).join("");
  return `${FRIEND_LIST_STORAGE_PREFIX}${token}`;
}

function getLocalStorage(): Storage | null {
  try {
    return typeof globalThis.localStorage === "undefined" ? null : globalThis.localStorage;
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Discard malformed fields/items and impose limits before data is returned to the UI. */
export function sanitizeFriendLists(value: unknown): FriendList[] {
  if (!Array.isArray(value)) return [];
  const result: FriendList[] = [];
  const seenListIds = new Set<string>();

  for (const item of value) {
    if (result.length >= MAX_FRIEND_LISTS) break;
    if (!isRecord(item)) continue;
    const { id, name, friendIds } = item;
    if (
      typeof id !== "string" ||
      id.length === 0 ||
      id.length > 200 ||
      seenListIds.has(id) ||
      typeof name !== "string" ||
      !normalizeFriendListName(name) ||
      !Array.isArray(friendIds)
    ) {
      continue;
    }

    const uniqueFriendIds = new Set<string>();
    for (const friendId of friendIds) {
      if (typeof friendId === "string" && friendId.length > 0 && friendId.length <= 200) {
        uniqueFriendIds.add(friendId);
        if (uniqueFriendIds.size >= MAX_FRIENDS_PER_LIST) break;
      }
    }
    seenListIds.add(id);
    result.push({ id, name: normalizeFriendListName(name)!, friendIds: [...uniqueFriendIds] });
  }
  return result;
}

export function readFriendLists(userId: string): FriendList[] {
  const key = storageKey(userId);
  const storage = getLocalStorage();
  if (!key || !storage) return [];
  try {
    const raw = storage.getItem(key);
    if (raw === null) return [];
    return sanitizeFriendLists(JSON.parse(raw) as unknown);
  } catch {
    // Corrupt JSON, denied storage, or browser quota/privacy errors all degrade to empty state.
    return [];
  }
}

export function saveFriendLists(userId: string, lists: unknown): boolean {
  const key = storageKey(userId);
  const storage = getLocalStorage();
  if (!key || !storage) return false;
  try {
    storage.setItem(key, JSON.stringify(sanitizeFriendLists(lists)));
    return true;
  } catch {
    return false;
  }
}

export function createFriendList(
  lists: readonly FriendList[],
  name: string,
  id = createFriendListId(),
): FriendList[] {
  const cleanName = normalizeFriendListName(name);
  const current = sanitizeFriendLists(lists);
  if (
    !cleanName ||
    current.length >= MAX_FRIEND_LISTS ||
    typeof id !== "string" ||
    !id ||
    current.some((list) => list.id === id)
  ) {
    return current;
  }
  return [...current, { id, name: cleanName, friendIds: [] }];
}

export function renameFriendList(
  lists: readonly FriendList[],
  listId: string,
  name: string,
): FriendList[] {
  const cleanName = normalizeFriendListName(name);
  const current = sanitizeFriendLists(lists);
  if (!cleanName) return current;
  return current.map((list) => (list.id === listId ? { ...list, name: cleanName } : list));
}

export function deleteFriendList(lists: readonly FriendList[], listId: string): FriendList[] {
  return sanitizeFriendLists(lists).filter((list) => list.id !== listId);
}

export function addFriendToList(
  lists: readonly FriendList[],
  listId: string,
  friendId: string,
  availableFriendIds: readonly string[],
): FriendList[] {
  const current = sanitizeFriendLists(lists);
  if (typeof friendId !== "string" || !friendId || !availableFriendIds.includes(friendId)) {
    return current;
  }
  return current.map((list) => {
    if (list.id !== listId || list.friendIds.includes(friendId)) return list;
    if (list.friendIds.length >= MAX_FRIENDS_PER_LIST) return list;
    return { ...list, friendIds: [...list.friendIds, friendId] };
  });
}

export function removeFriendFromList(
  lists: readonly FriendList[],
  listId: string,
  friendId: string,
): FriendList[] {
  return sanitizeFriendLists(lists).map((list) =>
    list.id === listId
      ? { ...list, friendIds: list.friendIds.filter((id) => id !== friendId) }
      : list,
  );
}

export function filterFriendsByList<T extends FriendListFriend>(
  friends: readonly T[],
  lists: readonly FriendList[],
  selectedListId: string | null,
): T[] {
  if (selectedListId === null) return [...friends];
  const selected = sanitizeFriendLists(lists).find((list) => list.id === selectedListId);
  if (!selected) return [...friends];
  const included = new Set(selected.friendIds);
  return friends.filter((friend) => included.has(friend.id));
}
