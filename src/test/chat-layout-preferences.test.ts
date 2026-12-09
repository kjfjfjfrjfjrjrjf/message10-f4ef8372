import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  CHAT_CONVERSATION_EVENT,
  CHAT_FOCUS_EVENT,
  CHAT_WIDE_VIEW_EVENT,
  CHAT_WIDE_VIEW_KEY,
  getChatWideViewPreference,
  isChatConversationActive,
  isChatFocusActive,
  setChatConversationActive,
  setChatFocusActive,
  setChatWideViewPreference,
  shouldExitChatWideViewOnEscape,
} from "@/lib/chat-layout-preferences";

beforeEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset["chatFocusActive"];
  delete document.documentElement.dataset["chatConversationActive"];
});

describe("chat layout preferences", () => {
  it("stores the wide-chat preference on this device and notifies the page", () => {
    const listener = vi.fn();
    window.addEventListener(CHAT_WIDE_VIEW_EVENT, listener);

    expect(getChatWideViewPreference()).toBe(false);
    setChatWideViewPreference(true);

    expect(localStorage.getItem(CHAT_WIDE_VIEW_KEY)).toBe("1");
    expect(getChatWideViewPreference()).toBe(true);
    expect(listener).toHaveBeenCalledOnce();
    window.removeEventListener(CHAT_WIDE_VIEW_EVENT, listener);
  });

  it("publishes when focus mode starts or ends", () => {
    const listener = vi.fn();
    window.addEventListener(CHAT_FOCUS_EVENT, listener);

    setChatFocusActive(true);
    expect(isChatFocusActive()).toBe(true);
    setChatFocusActive(false);
    expect(isChatFocusActive()).toBe(false);
    expect(listener).toHaveBeenCalledTimes(2);

    window.removeEventListener(CHAT_FOCUS_EVENT, listener);
  });

  it("publishes when a conversation opens or closes so the shell can expand vertically", () => {
    const listener = vi.fn();
    window.addEventListener(CHAT_CONVERSATION_EVENT, listener);

    setChatConversationActive(true);
    expect(isChatConversationActive()).toBe(true);
    setChatConversationActive(false);
    expect(isChatConversationActive()).toBe(false);
    expect(listener).toHaveBeenCalledTimes(2);

    window.removeEventListener(CHAT_CONVERSATION_EVENT, listener);
  });

  it("exits wide chat on Escape unless a dialog already owns Escape", () => {
    const escape = new KeyboardEvent("keydown", { key: "Escape" });
    const otherKey = new KeyboardEvent("keydown", { key: "Enter" });
    const preventedEscape = new KeyboardEvent("keydown", { key: "Escape", cancelable: true });
    preventedEscape.preventDefault();

    expect(shouldExitChatWideViewOnEscape(escape, true, false)).toBe(true);
    expect(shouldExitChatWideViewOnEscape(otherKey, true, false)).toBe(false);
    expect(shouldExitChatWideViewOnEscape(escape, false, false)).toBe(false);
    expect(shouldExitChatWideViewOnEscape(escape, true, true)).toBe(false);
    expect(shouldExitChatWideViewOnEscape(preventedEscape, true, false)).toBe(false);
  });
});
