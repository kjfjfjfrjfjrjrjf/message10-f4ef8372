export type MessageSource = "friend" | "group";
export type MessageCursor = { id: string; createdAt: string; source: MessageSource };
export type MergeableMessage = { id: string; created_at: string; source: MessageSource };

export function compareNewestFirst(a: MergeableMessage, b: MergeableMessage): number {
  return (
    b.created_at.localeCompare(a.created_at) ||
    (a.source === b.source ? 0 : a.source === "friend" ? -1 : 1) ||
    b.id.localeCompare(a.id)
  );
}

export function isAfterMessageCursor(row: MergeableMessage, cursor: MessageCursor): boolean {
  return compareNewestFirst(row, { ...cursor, created_at: cursor.createdAt }) > 0;
}

export function filterAttachmentsByGroup<
  Item extends { source: MessageSource; conversationId: string },
>(items: Item[], groupId: string | null): Item[] {
  return groupId === null
    ? items
    : items.filter((item) => item.source === "group" && item.conversationId === groupId);
}

export function attachmentConversationLabel(
  source: MessageSource,
  conversationName: string,
): string {
  return `${source === "friend" ? "個人" : "グループ"}・${conversationName}`;
}

export function mergeNewestFirstPage<
  FriendRow extends MergeableMessage,
  GroupRow extends MergeableMessage,
>(
  friendRows: FriendRow[],
  groupRows: GroupRow[],
  pageSize: number,
): { rows: (FriendRow | GroupRow)[]; hasMore: boolean; cursor: MessageCursor | null } {
  const merged = [...friendRows, ...groupRows].sort(compareNewestFirst);
  const rows = merged.slice(0, pageSize);
  const lastRow = rows.at(-1);
  return {
    rows,
    hasMore: merged.length > pageSize,
    cursor: lastRow
      ? { id: lastRow.id, createdAt: lastRow.created_at, source: lastRow.source }
      : null,
  };
}
