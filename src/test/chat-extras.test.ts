import { describe, expect, it } from "vitest";
import { pinnedFirst, summarizeReactions, type Reaction } from "@/lib/chat-extras";

const r = (id: string, user_id: string, emoji: string): Reaction => ({
  id,
  message_id: "m",
  group_message_id: null,
  user_id,
  emoji,
});

describe("pinnedFirst", () => {
  it("puts pinned chats on top and keeps the order of the rest", () => {
    const items = [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }];
    expect(pinnedFirst(items, new Set(["c", "b"])).map((i) => i.id)).toEqual(["b", "c", "a", "d"]);
  });
});

describe("summarizeReactions", () => {
  it("counts each emoji and marks the ones I added", () => {
    const out = summarizeReactions(
      [r("1", "me", "❤️"), r("2", "you", "❤️"), r("3", "you", "👍")],
      "me",
    );
    expect(out).toEqual([
      { emoji: "👍", count: 1, mine: false, userIds: ["you"] },
      { emoji: "❤️", count: 2, mine: true, userIds: ["me", "you"] },
    ]);
  });
});
