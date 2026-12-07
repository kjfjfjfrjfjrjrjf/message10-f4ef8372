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

describe("notification history", () => {
  beforeEach(() => {
    localStorage.removeItem(notificationHistoryStorageKey);
  });

  it("stores new notifications once and counts unread items", () => {
    const item = {
      id: "message:1",
      kind: "message" as const,
      title: "友だち",
      body: "こんにちは",
      url: "/chats?with=friend",
    };
    addNotificationHistory(item);
    addNotificationHistory(item);

    expect(getNotificationHistory()).toHaveLength(1);
    expect(getUnreadNotificationCount()).toBe(1);
  });

  it("supports individual and bulk read state changes", () => {
    addNotificationHistory({
      id: "message:1",
      kind: "message",
      title: "A",
      body: "1",
      url: "/chats",
    });
    addNotificationHistory({
      id: "message:2",
      kind: "message",
      title: "B",
      body: "2",
      url: "/chats",
    });
    markNotificationHistoryRead("message:1");
    expect(getUnreadNotificationCount()).toBe(1);

    markAllNotificationsRead();
    expect(getUnreadNotificationCount()).toBe(0);
  });

  it("clears all history", () => {
    addNotificationHistory({
      id: "friend-request:1",
      kind: "friend_request",
      title: "申請",
      body: "確認",
      url: "/friends",
    });
    clearNotificationHistory();
    expect(getNotificationHistory()).toEqual([]);
  });
});
