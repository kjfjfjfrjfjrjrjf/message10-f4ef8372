export const CHAT_BACKGROUND_CHANGE_EVENT = "soratalk:chat-background-change";

export const CHAT_BACKGROUNDS = ["default", "sky", "forest", "sakura", "night"] as const;

export type ChatBackground = (typeof CHAT_BACKGROUNDS)[number];
export type ChatBackgroundConversationType = string;

export const CHAT_BACKGROUND_OPTIONS: ReadonlyArray<{
  value: ChatBackground;
  label: string;
}> = [
  { value: "default", label: "既定" },
  { value: "sky", label: "空色" },
  { value: "forest", label: "森" },
  { value: "sakura", label: "薄桜" },
  { value: "night", label: "夜" },
];

const CHAT_BACKGROUND_PREFIX = "soratalk-chat-background:";

const BACKGROUND_CLASSES: Record<ChatBackground, string> = {
  default: "",
  sky: "bg-gradient-to-br from-sky-50 via-background to-cyan-50 dark:from-sky-950/20 dark:via-background dark:to-cyan-950/20",
  forest:
    "bg-gradient-to-br from-emerald-50 via-background to-green-50 dark:from-emerald-950/20 dark:via-background dark:to-green-950/20",
  sakura:
    "bg-gradient-to-br from-rose-50 via-background to-pink-50 dark:from-rose-950/20 dark:via-background dark:to-pink-950/20",
  night:
    "bg-gradient-to-br from-slate-100 via-background to-indigo-50 dark:from-slate-900/60 dark:via-background dark:to-indigo-950/30",
};

function chatBackgroundKey(
  userId: string,
  conversationType: ChatBackgroundConversationType,
  conversationId: string,
): string {
  return `${CHAT_BACKGROUND_PREFIX}${encodeURIComponent(userId)}:${encodeURIComponent(conversationType)}:${encodeURIComponent(conversationId)}`;
}

function isChatBackground(value: string | null): value is ChatBackground {
  return value !== null && (CHAT_BACKGROUNDS as readonly string[]).includes(value);
}

/** Returns the saved background token, or the default when storage is unavailable. */
export function getChatBackground(
  userId: string,
  conversationType: ChatBackgroundConversationType,
  conversationId: string,
): ChatBackground {
  if (typeof window === "undefined") return "default";
  try {
    const value = window.localStorage.getItem(
      chatBackgroundKey(userId, conversationType, conversationId),
    );
    return isChatBackground(value) ? value : "default";
  } catch {
    return "default";
  }
}

/** Saves a background on this device and notifies listeners in this tab. */
export function setChatBackground(
  userId: string,
  conversationType: ChatBackgroundConversationType,
  conversationId: string,
  background: ChatBackground,
): void {
  if (typeof window === "undefined") return;

  const key = chatBackgroundKey(userId, conversationType, conversationId);
  try {
    if (background === "default") window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, background);
  } catch {
    // Keep the setting usable when browser storage is disabled or full.
  }

  try {
    window.dispatchEvent(
      new CustomEvent(CHAT_BACKGROUND_CHANGE_EVENT, { detail: { key, background } }),
    );
  } catch {
    // Event dispatch can be unavailable in non-browser test and server environments.
  }
}

/** Returns the CSS classes for a conversation's saved background. */
export function getChatBackgroundClass(
  userId: string,
  conversationType: ChatBackgroundConversationType,
  conversationId: string,
): string {
  return BACKGROUND_CLASSES[getChatBackground(userId, conversationType, conversationId)];
}

/** Builds the storage key used to filter background updates for a conversation. */
export function getChatBackgroundStorageKey(
  userId: string,
  conversationType: ChatBackgroundConversationType,
  conversationId: string,
): string {
  return chatBackgroundKey(userId, conversationType, conversationId);
}
