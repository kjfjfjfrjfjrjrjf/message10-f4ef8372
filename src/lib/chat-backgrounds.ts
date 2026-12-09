import type { CSSProperties } from "react";

export const CHAT_BACKGROUND_CHANGE_EVENT = "soratalk:chat-background-change";
export type ChatBackgroundConversationType = string;
export type ChatBackground = string;

const PALETTES = [
  { id: "sky", label: "空", hue: 202 },
  { id: "forest", label: "森", hue: 143 },
  { id: "sakura", label: "桜", hue: 342 },
  { id: "night", label: "夜", hue: 258 },
  { id: "ocean", label: "海", hue: 222 },
  { id: "lavender", label: "藤", hue: 278 },
  { id: "coral", label: "珊瑚", hue: 12 },
  { id: "sand", label: "砂浜", hue: 38 },
  { id: "lemon", label: "柑橘", hue: 63 },
  { id: "mint", label: "ミント", hue: 169 },
] as const;

type ChatBackgroundOption = {
  value: string;
  label: string;
  family: string;
  index: number;
  hue: number;
  saturation: number;
};

/** Exactly 100 saved presets. The first four IDs preserve earlier user selections. */
export const CHAT_BACKGROUND_OPTIONS: ReadonlyArray<ChatBackgroundOption> = PALETTES.flatMap(
  (palette, familyIndex) =>
    Array.from({ length: 10 }, (_, variant) => {
      const index = familyIndex * 10 + variant;
      return {
        value: variant === 0 ? palette.id : `${palette.id}-${String(variant + 1).padStart(2, "0")}`,
        label: `${palette.label} ${String(variant + 1).padStart(2, "0")}`,
        family: palette.label,
        index,
        hue: (palette.hue + (variant - 4) * 3 + 360) % 360,
        saturation: 48 + ((familyIndex + variant) % 6) * 6,
      };
    }),
);

export const CHAT_BACKGROUNDS: ReadonlyArray<string> = [
  "default",
  ...CHAT_BACKGROUND_OPTIONS.map((option) => option.value),
];

const CHAT_BACKGROUND_PREFIX = "soratalk-chat-background:";

function chatBackgroundKey(
  userId: string,
  conversationType: ChatBackgroundConversationType,
  conversationId: string,
): string {
  return `${CHAT_BACKGROUND_PREFIX}${encodeURIComponent(userId)}:${encodeURIComponent(conversationType)}:${encodeURIComponent(conversationId)}`;
}

export function isChatBackground(value: unknown): value is ChatBackground {
  return (
    value === "default" ||
    (typeof value === "string" && CHAT_BACKGROUND_OPTIONS.some((option) => option.value === value))
  );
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
  if (typeof window === "undefined" || !isChatBackground(background)) return;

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

/** Creates a vivid but translucent background that stays readable in light and dark themes. */
export function getChatBackgroundStyle(background: ChatBackground): CSSProperties {
  const option = CHAT_BACKGROUND_OPTIONS.find((candidate) => candidate.value === background);
  if (!option) return {};

  const { index, hue, saturation } = option;
  const secondHue = (hue + 22 + ((index * 13) % 37)) % 360;
  const angle = (index * 37 + 24) % 360;
  const opacity = 0.18 + (index % 4) * 0.035;
  const wash = `linear-gradient(${angle}deg, hsla(${hue}, ${saturation}%, 68%, ${opacity}), hsla(${secondHue}, ${saturation}%, 62%, ${opacity + 0.04}))`;
  let texture: string;
  let backgroundSize = "auto";

  switch (index % 4) {
    case 0:
      texture = `radial-gradient(ellipse at 16% 14%, hsla(${hue}, ${saturation}%, 58%, 0.3), transparent 58%)`;
      break;
    case 1:
      texture = `radial-gradient(ellipse at 84% 86%, hsla(${secondHue}, ${saturation}%, 58%, 0.3), transparent 58%)`;
      break;
    case 2:
      texture = `repeating-linear-gradient(${angle + 42}deg, hsla(${hue}, ${saturation}%, 48%, 0.1) 0 1px, transparent 1px 22px)`;
      break;
    default:
      texture = `radial-gradient(circle, hsla(${hue}, ${saturation}%, 48%, 0.17) 1px, transparent 1.6px)`;
      backgroundSize = "20px 20px, auto";
      break;
  }

  return {
    backgroundColor: "var(--muted)",
    backgroundImage: `${texture}, ${wash}`,
    backgroundSize,
  };
}

/** Builds the storage key used to filter background updates for a conversation. */
export function getChatBackgroundStorageKey(
  userId: string,
  conversationType: ChatBackgroundConversationType,
  conversationId: string,
): string {
  return chatBackgroundKey(userId, conversationType, conversationId);
}
