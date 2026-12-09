import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChatBackgroundSetting } from "@/components/ChatBackgroundSetting";
import {
  CHAT_BACKGROUND_CHANGE_EVENT,
  getChatBackground,
  getChatBackgroundClass,
  getChatBackgroundStorageKey,
  setChatBackground,
} from "@/lib/chat-backgrounds";

const conversation = {
  userId: "user-a",
  conversationType: "direct",
  conversationId: "alice:123",
};

describe("per-conversation chat backgrounds", () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it("stores backgrounds separately by user, conversation type, and conversation ID", () => {
    expect(getChatBackground("user-a", "direct", "alice:123")).toBe("default");

    setChatBackground("user-a", "direct", "alice:123", "sky");
    setChatBackground("user-a", "group", "alice:123", "forest");
    setChatBackground("user-b", "direct", "alice:123", "sakura");

    expect(getChatBackground("user-a", "direct", "alice:123")).toBe("sky");
    expect(getChatBackground("user-a", "group", "alice:123")).toBe("forest");
    expect(getChatBackground("user-b", "direct", "alice:123")).toBe("sakura");
    expect(getChatBackground("user-a", "direct", "bob")).toBe("default");
  });

  it("uses a safe default for unknown values and removes the key when reset", () => {
    localStorage.setItem(getChatBackgroundStorageKey("user-a", "direct", "alice:123"), "neon");
    expect(getChatBackground("user-a", "direct", "alice:123")).toBe("default");

    setChatBackground("user-a", "direct", "alice:123", "night");
    expect(getChatBackground("user-a", "direct", "alice:123")).toBe("night");
    setChatBackground("user-a", "direct", "alice:123", "default");
    expect(getChatBackground("user-a", "direct", "alice:123")).toBe("default");
  });

  it("returns the static CSS class token for the stored choice", () => {
    expect(getChatBackgroundClass("user-a", "direct", "alice:123")).toBe("");
    setChatBackground("user-a", "direct", "alice:123", "sky");
    expect(getChatBackgroundClass("user-a", "direct", "alice:123")).toContain("from-sky-50");
  });

  it("does not throw when browser storage is unavailable", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("storage disabled");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("storage disabled");
    });

    expect(getChatBackground("user-a", "direct", "alice:123")).toBe("default");
    expect(() => setChatBackground("user-a", "direct", "alice:123", "forest")).not.toThrow();
  });

  it("keeps the selection usable in the current tab when storage is unavailable", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("storage disabled");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("storage disabled");
    });
    render(<ChatBackgroundSetting {...conversation} />);

    fireEvent.change(screen.getByRole("combobox"), { target: { value: "forest" } });

    expect(screen.getByRole("combobox")).toHaveValue("forest");
  });

  it("updates settings in the same tab through the background event", () => {
    render(
      <>
        <ChatBackgroundSetting {...conversation} />
        <ChatBackgroundSetting {...conversation} />
      </>,
    );

    const selects = screen.getAllByRole("combobox");
    fireEvent.change(selects[0]!, { target: { value: "sakura" } });

    expect(selects[0]).toHaveValue("sakura");
    expect(selects[1]).toHaveValue("sakura");
    expect(getChatBackground("user-a", "direct", "alice:123")).toBe("sakura");
    expect(
      screen.getAllByText(
        "背景はこの端末にだけ保存されます。相手や他の端末の表示には影響しません。",
      ),
    ).toHaveLength(2);
  });

  it("updates from another tab's storage event", () => {
    render(<ChatBackgroundSetting {...conversation} />);
    const key = getChatBackgroundStorageKey("user-a", "direct", "alice:123");
    localStorage.setItem(key, "night");
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key, newValue: "night" }));
    });

    expect(screen.getByRole("combobox")).toHaveValue("night");
  });

  it("announces its key to same-tab event listeners", () => {
    const listener = vi.fn();
    window.addEventListener(CHAT_BACKGROUND_CHANGE_EVENT, listener);
    setChatBackground("user-a", "direct", "alice:123", "sky");
    window.removeEventListener(CHAT_BACKGROUND_CHANGE_EVENT, listener);

    expect(listener).toHaveBeenCalledOnce();
    expect(listener.mock.calls[0]?.[0]).toMatchObject({
      detail: { key: getChatBackgroundStorageKey("user-a", "direct", "alice:123") },
    });
  });
});
