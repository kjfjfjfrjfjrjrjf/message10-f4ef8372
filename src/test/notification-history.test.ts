import { beforeEach, describe, expect, it } from "vitest";
import {
  addNotificationHistory,
  clearNotificationHistory,
  getNotificationHistory,
  getUnreadNotificationCount,
  markAllNotificationsRead,
  markNotificationHistoryRead,
  notificationHistoryStorageKey,
} from "@/lib/notification-history";

const legacyStorageKey = "soratalk:notification-history";

function notification(id: string, title: string, body: string) {
  return {
    id,
    kind: "message" as const,
    title,
    body,
    url: "/chats?with=friend",
  };
}

describe("notification history", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("stores histories under distinct authenticated-user keys without reading shared legacy data", () => {
    const legacyItem = {
      ...notification("legacy", "legacy title", "legacy body"),
      createdAt: new Date().toISOString(),
      read: false,
    };
    localStorage.setItem(legacyStorageKey, JSON.stringify([legacyItem]));

    addNotificationHistory("user-a", notification("message:1", "A title", "A body"));
    addNotificationHistory("user-b", notification("message:1", "B title", "B body"));

    expect(notificationHistoryStorageKey("user-a")).not.toBe(
      notificationHistoryStorageKey("user-b"),
    );
    expect(getNotificationHistory("user-a").map(({ title, body }) => [title, body])).toEqual([
      ["A title", "A body"],
    ]);
    expect(getNotificationHistory("user-b").map(({ title, body }) => [title, body])).toEqual([
      ["B title", "B body"],
    ]);
    expect(localStorage.getItem(legacyStorageKey)).toBe(JSON.stringify([legacyItem]));
  });

  it("stores new notifications once and counts unread items for only the selected user", () => {
    const item = notification("message:1", "友だち", "こんにちは");
    addNotificationHistory("user-a", item);
    addNotificationHistory("user-a", item);
    addNotificationHistory("user-b", notification("message:2", "別の友だち", "別の本文"));

    expect(getNotificationHistory("user-a")).toHaveLength(1);
    expect(getUnreadNotificationCount("user-a")).toBe(1);
    expect(getUnreadNotificationCount("user-b")).toBe(1);
  });

  it("supports individual and bulk read state changes within one user's history", () => {
    addNotificationHistory("user-a", notification("message:1", "A", "1"));
    addNotificationHistory("user-a", notification("message:2", "B", "2"));
    addNotificationHistory("user-b", notification("message:3", "C", "3"));

    markNotificationHistoryRead("user-a", "message:1");
    expect(getUnreadNotificationCount("user-a")).toBe(1);
    expect(getUnreadNotificationCount("user-b")).toBe(1);

    markAllNotificationsRead("user-a");
    expect(getUnreadNotificationCount("user-a")).toBe(0);
    expect(getUnreadNotificationCount("user-b")).toBe(1);
  });

  it("clears only the selected user's key and leaves other and legacy keys untouched", () => {
    const legacyValue = "do not remove";
    localStorage.setItem(legacyStorageKey, legacyValue);
    addNotificationHistory("user-a", notification("message:1", "A", "1"));
    addNotificationHistory("user-b", notification("message:2", "B", "2"));

    clearNotificationHistory("user-a");

    expect(getNotificationHistory("user-a")).toEqual([]);
    expect(getNotificationHistory("user-b")).toHaveLength(1);
    expect(localStorage.getItem(notificationHistoryStorageKey("user-a"))).toBeNull();
    expect(localStorage.getItem(notificationHistoryStorageKey("user-b"))).not.toBeNull();
    expect(localStorage.getItem(legacyStorageKey)).toBe(legacyValue);
  });

  it("requires a non-empty authenticated user ID to derive a storage key", () => {
    expect(() => notificationHistoryStorageKey("")).toThrow("A signed-in user ID is required");
  });
});
