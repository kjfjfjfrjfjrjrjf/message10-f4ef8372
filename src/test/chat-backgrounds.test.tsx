import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChatBackgroundSetting } from "@/components/ChatBackgroundSetting";
import { useChatBackground } from "@/hooks/use-chat-background";
import {
  CHAT_BACKGROUNDS,
  CHAT_BACKGROUND_CHANGE_EVENT,
  CHAT_BACKGROUND_OPTIONS,
  getChatBackground,
  getChatBackgroundStyle,
  getChatBackgroundStorageKey,
  setChatBackground,
} from "@/lib/chat-backgrounds";

const conversation = {
  userId: "user-a",
  conversationType: "direct",
  conversationId: "alice:123",
};

function BackgroundPreview() {
  const background = useChatBackground(
    conversation.userId,
    conversation.conversationType,
    conversation.conversationId,
  );
  return (
    <div
      data-testid="background-preview"
      data-background={background}
      style={getChatBackgroundStyle(background)}
    />
  );
}

describe("per-conversation chat backgrounds", () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it("offers exactly 100 individually styled presets plus the default", () => {
    expect(CHAT_BACKGROUND_OPTIONS).toHaveLength(100);
    expect(new Set(CHAT_BACKGROUND_OPTIONS.map((option) => option.value)).size).toBe(100);
    expect(new Set(CHAT_BACKGROUND_OPTIONS.map((option) => option.label)).size).toBe(100);
    expect(CHAT_BACKGROUNDS).toHaveLength(101);
    expect(
      CHAT_BACKGROUND_OPTIONS.every(
        (option) => getChatBackgroundStyle(option.value).backgroundImage,
      ),
    ).toBe(true);
    expect(
      new Set(
        CHAT_BACKGROUND_OPTIONS.map((option) => {
          const style = getChatBackgroundStyle(option.value);
          return `${style.backgroundImage}|${style.backgroundSize}`;
        }),
      ).size,
    ).toBe(100);
  });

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
    expect(getChatBackgroundStyle("default")).toEqual({});
  });

  it("makes the selected theme visible in the actual background style", () => {
    setChatBackground("user-a", "direct", "alice:123", "sky");
    const style = getChatBackgroundStyle(getChatBackground("user-a", "direct", "alice:123"));
    expect(style.backgroundColor).toBe("var(--muted)");
    expect(style.backgroundImage).toContain("linear-gradient");
    expect(style.backgroundImage).not.toBe(getChatBackgroundStyle("forest").backgroundImage);
  });

  it("updates the chat preview immediately when a preset is selected", () => {
    render(
      <>
        <ChatBackgroundSetting {...conversation} />
        <BackgroundPreview />
      </>,
    );

    fireEvent.click(screen.getByRole("button", { name: "森 01" }));

    expect(screen.getByTestId("background-preview")).toHaveAttribute("data-background", "forest");
    expect(screen.getByRole("button", { name: "森 01" })).toHaveAttribute("aria-pressed", "true");
  });

  it("keeps the current tab responsive when storage is unavailable", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("storage disabled");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("storage disabled");
    });
    render(
      <>
        <ChatBackgroundSetting {...conversation} />
        <BackgroundPreview />
      </>,
    );

    fireEvent.click(screen.getByRole("button", { name: "森 01" }));

    expect(screen.getByRole("button", { name: "森 01" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("background-preview")).toHaveAttribute("data-background", "forest");
  });

  it("updates other open settings in the same tab", () => {
    render(
      <>
        <ChatBackgroundSetting {...conversation} />
        <ChatBackgroundSetting {...conversation} />
      </>,
    );

    const sakuraButtons = screen.getAllByRole("button", { name: "桜 01" });
    fireEvent.click(sakuraButtons[0]!);

    expect(sakuraButtons[0]).toHaveAttribute("aria-pressed", "true");
    expect(sakuraButtons[1]).toHaveAttribute("aria-pressed", "true");
    expect(getChatBackground("user-a", "direct", "alice:123")).toBe("sakura");
  });

  it("updates from another tab's storage event", () => {
    render(
      <>
        <ChatBackgroundSetting {...conversation} />
        <BackgroundPreview />
      </>,
    );
    const key = getChatBackgroundStorageKey("user-a", "direct", "alice:123");
    localStorage.setItem(key, "night");
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key, newValue: "night" }));
    });

    expect(screen.getByRole("button", { name: "夜 01" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("background-preview")).toHaveAttribute("data-background", "night");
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
