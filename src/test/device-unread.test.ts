import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearDeviceUnread,
  deviceUnreadStorageKey,
  listDeviceUnread,
  markDeviceUnread,
  subscribeToDeviceUnread,
} from "@/lib/device-unread";

describe("device unread state", () => {
  beforeEach(() => {
    localStorage.removeItem(deviceUnreadStorageKey);
  });

  it("stores timestamps by conversation type and replaces an existing mark", () => {
    markDeviceUnread("user-a", "friend", "chat-1", "2026-01-01T00:00:00.000Z");
    markDeviceUnread("user-a", "friend", "chat-1", "2026-01-02T00:00:00.000Z");
    markDeviceUnread("user-a", "group", "chat-1", "2026-01-03T00:00:00.000Z");

    expect(listDeviceUnread("user-a")).toEqual([
      {
        conversationType: "friend",
        conversationId: "chat-1",
        markedAt: "2026-01-02T00:00:00.000Z",
      },
      {
        conversationType: "group",
        conversationId: "chat-1",
        markedAt: "2026-01-03T00:00:00.000Z",
      },
    ]);
  });

  it("keeps each user's state separate and preserves other users when saving", () => {
    markDeviceUnread("user-a", "friend", "chat-a", "2026-01-01T00:00:00.000Z");
    markDeviceUnread("user-b", "group", "chat-b", "2026-01-02T00:00:00.000Z");
    markDeviceUnread("user-a", "group", "chat-c", "2026-01-03T00:00:00.000Z");

    expect(listDeviceUnread("user-a").map((item) => item.conversationId)).toEqual([
      "chat-a",
      "chat-c",
    ]);
    expect(listDeviceUnread("user-b")).toEqual([
      {
        conversationType: "group",
        conversationId: "chat-b",
        markedAt: "2026-01-02T00:00:00.000Z",
      },
    ]);
  });

  it("clears only the selected conversation", () => {
    markDeviceUnread("user-a", "friend", "chat-1", "2026-01-01T00:00:00.000Z");
    markDeviceUnread("user-a", "group", "chat-1", "2026-01-02T00:00:00.000Z");
    markDeviceUnread("user-b", "friend", "chat-1", "2026-01-03T00:00:00.000Z");

    clearDeviceUnread("user-a", "friend", "chat-1");

    expect(listDeviceUnread("user-a")).toEqual([
      {
        conversationType: "group",
        conversationId: "chat-1",
        markedAt: "2026-01-02T00:00:00.000Z",
      },
    ]);
    expect(listDeviceUnread("user-b")).toHaveLength(1);
  });

  it("returns an empty list for malformed JSON and ignores invalid records", () => {
    localStorage.setItem(deviceUnreadStorageKey, "not-json");
    expect(listDeviceUnread("user-a")).toEqual([]);

    localStorage.setItem(
      deviceUnreadStorageKey,
      JSON.stringify({
        "user-a": [
          { conversationType: "friend", conversationId: "valid", markedAt: "now" },
          { conversationType: "other", conversationId: "invalid", markedAt: "now" },
        ],
      }),
    );
    expect(listDeviceUnread("user-a")).toEqual([
      { conversationType: "friend", conversationId: "valid", markedAt: "now" },
    ]);
  });

  it("notifies same-tab subscribers when state changes and supports unsubscribe", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeToDeviceUnread(listener);

    markDeviceUnread("user-a", "friend", "chat-1", "2026-01-01T00:00:00.000Z");
    expect(listener).toHaveBeenCalledTimes(1);

    unsubscribe();
    clearDeviceUnread("user-a", "friend", "chat-1");
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
