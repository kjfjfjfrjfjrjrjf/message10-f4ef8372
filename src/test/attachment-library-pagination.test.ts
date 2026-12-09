import { describe, expect, it } from "vitest";
import {
  attachmentConversationLabel,
  filterAttachmentsByGroup,
  isAfterMessageCursor,
  mergeNewestFirstPage,
} from "@/components/AttachmentLibrary";

type Row = {
  id: string;
  created_at: string;
  source: "friend" | "group";
};

function makeRows(source: Row["source"], count: number, firstRank: number): Row[] {
  const newest = Date.parse("2026-01-01T00:00:00.000Z");
  return Array.from({ length: count }, (_, index) => ({
    id: `${source}-${String(index).padStart(3, "0")}`,
    created_at: new Date(newest - (firstRank + index) * 1_000).toISOString(),
    source,
  }));
}

function fetchSourcePage(
  rows: Row[],
  cursor: ReturnType<typeof mergeNewestFirstPage>["cursor"],
  size: number,
) {
  return rows
    .filter((row) => !cursor || isAfterMessageCursor(row, cursor))
    .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id))
    .slice(0, size + 1);
}

describe("attachment-library global pagination", () => {
  it("keeps busy-source attachments ahead of quieter-source rows across page boundaries", () => {
    const friendRows = makeRows("friend", 60, 0);
    const groupRows = makeRows("group", 5, 70);
    const firstPage = mergeNewestFirstPage(
      fetchSourcePage(friendRows, null, 50),
      fetchSourcePage(groupRows, null, 50),
      50,
    );
    const secondPage = mergeNewestFirstPage(
      fetchSourcePage(friendRows, firstPage.cursor, 50),
      fetchSourcePage(groupRows, firstPage.cursor, 50),
      50,
    );

    expect(firstPage.rows.map((row) => row.id)).toEqual(
      friendRows.slice(0, 50).map((row) => row.id),
    );
    expect(firstPage.hasMore).toBe(true);
    expect(secondPage.rows.map((row) => row.id)).toEqual([
      ...friendRows.slice(50).map((row) => row.id),
      ...groupRows.map((row) => row.id),
    ]);
    expect(secondPage.hasMore).toBe(false);
    expect([...firstPage.rows, ...secondPage.rows].map((row) => row.id)).toEqual(
      [...friendRows, ...groupRows].map((row) => row.id),
    );
  });

  it("filters the current page to a selected group while preserving the all-conversations view", () => {
    const items = [
      { id: "friend-1", source: "friend" as const, conversationId: "friend-1" },
      { id: "group-a-1", source: "group" as const, conversationId: "group-a" },
      { id: "group-b-1", source: "group" as const, conversationId: "group-b" },
      { id: "group-a-2", source: "group" as const, conversationId: "group-a" },
    ];

    expect(filterAttachmentsByGroup(items, null)).toEqual(items);
    expect(filterAttachmentsByGroup(items, "group-a").map((item) => item.id)).toEqual([
      "group-a-1",
      "group-a-2",
    ]);
    expect(filterAttachmentsByGroup(items, "missing-group")).toEqual([]);
  });

  it("labels individual and group conversations with their types and names", () => {
    expect(attachmentConversationLabel("friend", "花子さんとの会話")).toBe(
      "個人・花子さんとの会話",
    );
    expect(attachmentConversationLabel("group", "開発チーム")).toBe("グループ・開発チーム");
  });

  it("applies the same global boundary to shared-link messages", () => {
    const friendRows = makeRows("friend", 31, 0);
    const groupRows = makeRows("group", 5, 40);
    const firstPage = mergeNewestFirstPage(
      fetchSourcePage(friendRows, null, 25),
      fetchSourcePage(groupRows, null, 25),
      25,
    );
    const secondPage = mergeNewestFirstPage(
      fetchSourcePage(friendRows, firstPage.cursor, 25),
      fetchSourcePage(groupRows, firstPage.cursor, 25),
      25,
    );

    expect(firstPage.rows.map((row) => row.id)).toEqual(
      friendRows.slice(0, 25).map((row) => row.id),
    );
    expect(firstPage.hasMore).toBe(true);
    expect(secondPage.rows.map((row) => row.id)).toEqual([
      ...friendRows.slice(25).map((row) => row.id),
      ...groupRows.map((row) => row.id),
    ]);
    expect(secondPage.hasMore).toBe(false);
  });
});
