import { describe, expect, it } from "vitest";
import { matchesConversationFilter } from "@/lib/conversation-filter";

describe("conversation list filter", () => {
  const base = {
    name: "家族グループ",
    query: "家族",
    unreadOnly: false,
    unreadCount: 0,
    deviceUnread: false,
    pinnedOnly: false,
    pinned: false,
  };

  it("combines case-insensitive name search with unread filtering", () => {
    expect(
      matchesConversationFilter({ ...base, query: "家族", unreadOnly: true, unreadCount: 2 }),
    ).toBe(true);
    expect(
      matchesConversationFilter({ ...base, query: "友達", unreadOnly: true, unreadCount: 2 }),
    ).toBe(false);
    expect(matchesConversationFilter({ ...base, unreadOnly: true })).toBe(false);
  });

  it("includes conversations marked unread only on this device", () => {
    expect(matchesConversationFilter({ ...base, unreadOnly: true, deviceUnread: true })).toBe(true);
  });

  it("keeps read conversations visible when the filter is off", () => {
    expect(matchesConversationFilter(base)).toBe(true);
  });

  it("shows pinned conversations and combines pinned with unread filters", () => {
    expect(matchesConversationFilter({ ...base, pinnedOnly: true, pinned: true })).toBe(true);
    expect(matchesConversationFilter({ ...base, pinnedOnly: true })).toBe(false);
    expect(
      matchesConversationFilter({ ...base, unreadOnly: true, unreadCount: 1, pinnedOnly: true }),
    ).toBe(false);
    expect(
      matchesConversationFilter({
        ...base,
        unreadOnly: true,
        unreadCount: 1,
        pinnedOnly: true,
        pinned: true,
      }),
    ).toBe(true);
  });
});
