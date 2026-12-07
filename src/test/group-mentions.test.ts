import { describe, expect, it } from "vitest";
import {
  decodeMentionToken,
  encodeMention,
  getMentionQuery,
  insertMentionAtQuery,
  mentionedUserIds,
} from "@/lib/group-mentions";

const alice = "123e4567-e89b-42d3-a456-426614174000";
const bob = "123e4567-e89b-42d3-a456-426614174001";

describe("group message mentions", () => {
  it("round trips unicode names as a compact token", () => {
    const token = encodeMention(alice, "山田 @花子");
    expect(decodeMentionToken(token)).toEqual({ userId: alice, displayName: "山田 @花子" });
  });

  it("rejects invalid recipient ids and malformed escapes", () => {
    expect(() => encodeMention("bad", "名前")).toThrow();
    expect(decodeMentionToken(`[[soratalk-mention:${alice}:%E0%A4%A]]`)).toBeNull();
  });

  it("extracts unique UUID recipients only; membership validation stays server-side", () => {
    const token = encodeMention(alice, "Alice");
    expect(mentionedUserIds(`${token} ${token} [[soratalk-mention:nope:Fake]]`)).toEqual([alice]);
  });

  it("detects and replaces only a trailing @name query", () => {
    expect(getMentionQuery("こんにちは @やまだ")).toEqual({ start: 6, query: "やまだ" });
    expect(getMentionQuery("email@host.test")).toBeNull();
    const token = encodeMention(bob, "Bob");
    expect(insertMentionAtQuery("Hey @Bo", token, 4)).toBe(`Hey ${token} `);
  });
});
