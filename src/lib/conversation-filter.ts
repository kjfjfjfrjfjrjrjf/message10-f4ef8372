export type ConversationFilterInput = {
  name: string;
  query: string;
  unreadOnly: boolean;
  unreadCount: number;
  deviceUnread: boolean;
  pinnedOnly: boolean;
  pinned: boolean;
};

/** Match the list search and the optional unread-only view. */
export function matchesConversationFilter({
  name,
  query,
  unreadOnly,
  unreadCount,
  deviceUnread,
  pinnedOnly,
  pinned,
}: ConversationFilterInput): boolean {
  const normalizedQuery = query.trim().toLowerCase();
  const matchesName = !normalizedQuery || name.toLowerCase().includes(normalizedQuery);
  const matchesUnread = !unreadOnly || unreadCount > 0 || deviceUnread;
  const matchesPinned = !pinnedOnly || pinned;
  return matchesName && matchesUnread && matchesPinned;
}
