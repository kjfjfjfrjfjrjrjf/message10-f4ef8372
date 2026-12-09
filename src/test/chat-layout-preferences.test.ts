import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  CHAT_FOCUS_EVENT,
  CHAT_WIDE_VIEW_EVENT,
  CHAT_WIDE_VIEW_KEY,
  getChatWideViewPreference,
  isChatFocusActive,
  setChatFocusActive,
  setChatWideViewPreference,
} from "@/lib/chat-layout-preferences";

beforeEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset["chatFocusActive"];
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

  it("publishes when the selected conversation enters or leaves focus mode", () => {
    const listener = vi.fn();
    window.addEventListener(CHAT_FOCUS_EVENT, listener);

    setChatFocusActive(true);
    expect(isChatFocusActive()).toBe(true);
    setChatFocusActive(false);
    expect(isChatFocusActive()).toBe(false);
    expect(listener).toHaveBeenCalledTimes(2);

    window.removeEventListener(CHAT_FOCUS_EVENT, listener);
  });
});
