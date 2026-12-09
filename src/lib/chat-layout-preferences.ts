export const CHAT_WIDE_VIEW_KEY = "soratalk-chat-wide-view";
export const CHAT_WIDE_VIEW_EVENT = "soratalk:chat-wide-view-change";
export const CHAT_FOCUS_EVENT = "soratalk:chat-focus-change";

export function getChatWideViewPreference(): boolean {
  return typeof window !== "undefined" && window.localStorage.getItem(CHAT_WIDE_VIEW_KEY) === "1";
}

export function setChatWideViewPreference(enabled: boolean): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(CHAT_WIDE_VIEW_KEY, enabled ? "1" : "0");
  window.dispatchEvent(new Event(CHAT_WIDE_VIEW_EVENT));
}

export function setChatFocusActive(active: boolean): void {
  if (typeof document === "undefined" || typeof window === "undefined") return;
  if (active) document.documentElement.dataset["chatFocusActive"] = "true";
  else delete document.documentElement.dataset["chatFocusActive"];
  window.dispatchEvent(new Event(CHAT_FOCUS_EVENT));
}

export function isChatFocusActive(): boolean {
  return (
    typeof document !== "undefined" &&
    document.documentElement.dataset["chatFocusActive"] === "true"
  );
}
