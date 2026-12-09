import { describe, expect, it } from "vitest";
import {
  decodeMentionToken,
  displayMentionText,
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

  it("round trips 30 Japanese BMP characters for display and recipient extraction", () => {
    const name = "あ".repeat(30);
    const token = encodeMention(alice, name);

    expect(token.split(":")[2]?.slice(0, -2)).toHaveLength(270);
    expect(decodeMentionToken(token)).toEqual({ userId: alice, displayName: name });
    expect(displayMentionText(token)).toBe(`@${name}`);
    expect(mentionedUserIds(token)).toEqual([alice]);
  });

  it("accepts a maximum-length name of 30 Unicode code points", () => {
    const name = "😀".repeat(30);
    const token = encodeMention(bob, name);

    expect(Array.from(name)).toHaveLength(30);
    expect(token.split(":")[2]?.slice(0, -2)).toHaveLength(360);
    expect(decodeMentionToken(token)).toEqual({ userId: bob, displayName: name });
    expect(displayMentionText(token)).toBe(`@${name}`);
    expect(mentionedUserIds(token)).toEqual([bob]);
  });

  it("truncates at a supplementary emoji without splitting its surrogate pair", () => {
    const name = `${"a".repeat(29)}😀b`;
    const expectedName = `${"a".repeat(29)}😀`;
    const token = encodeMention(alice, name);

    expect(decodeMentionToken(token)).toEqual({ userId: alice, displayName: expectedName });
    expect(displayMentionText(token)).toBe(`@${expectedName}`);
    expect(mentionedUserIds(token)).toEqual([alice]);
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
