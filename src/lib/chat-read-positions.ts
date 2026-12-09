import { supabase } from "@/integrations/supabase/client";

export type ChatReadPositionKind = "friend" | "group";

export type ChatReadPosition = {
  conversationType: ChatReadPositionKind;
  conversationId: string;
  lastReadMessageId: string | null;
  lastReadAt: string;
};

type ChatReadPositionRow = {
  user_id: string;
  conversation_type: ChatReadPositionKind;
  conversation_id: string;
  last_read_message_id: string | null;
  last_read_at: string;
};

type DbError = { message: string };
type QueryResult<T> = { data: T; error: DbError | null };
type FilterQuery = {
  eq(column: string, value: string): FilterQuery;
  maybeSingle(): PromiseLike<QueryResult<ChatReadPositionRow | null>>;
};
type UpsertResult = { error: DbError | null };
type ReadPositionTable = {
  select(columns: string): FilterQuery;
  upsert(row: ChatReadPositionRow, options: { onConflict: string }): PromiseLike<UpsertResult>;
};
type ReadPositionClient = {
  from(table: "chat_read_positions"): ReadPositionTable;
};

const TABLE = "chat_read_positions" as const;
const COLUMNS = "user_id, conversation_type, conversation_id, last_read_message_id, last_read_at";
const CONFLICT_KEY = "user_id,conversation_type,conversation_id";

// The generated Supabase Database type can lag a newly authored migration. Keep the
// unchecked boundary local and expose only this table's small, explicitly typed API.
function tableClient(): ReadPositionClient {
  return supabase as unknown as ReadPositionClient;
}

function assertConversation(kind: ChatReadPositionKind, conversationId: string): void {
  if (kind !== "friend" && kind !== "group") {
    throw new TypeError("会話種別が不正です");
  }
  if (!conversationId.trim()) throw new TypeError("会話IDが必要です");
}

function normalizeReadAt(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) throw new TypeError("既読日時が不正です");
  return date.toISOString();
}

function mapRow(row: ChatReadPositionRow): ChatReadPosition {
  if (
    (row.conversation_type !== "friend" && row.conversation_type !== "group") ||
    typeof row.conversation_id !== "string" ||
    typeof row.last_read_at !== "string" ||
    !Number.isFinite(Date.parse(row.last_read_at)) ||
    (row.last_read_message_id !== null && typeof row.last_read_message_id !== "string")
  ) {
    throw new Error("会話既読位置の応答形式が不正です");
  }
  return {
    conversationType: row.conversation_type,
    conversationId: row.conversation_id,
    lastReadMessageId: row.last_read_message_id,
    lastReadAt: row.last_read_at,
  };
}

/** Load the signed-in user's saved position; row visibility is enforced by RLS. */
export async function loadChatReadPosition(
  kind: ChatReadPositionKind,
  conversationId: string,
): Promise<ChatReadPosition | null> {
  assertConversation(kind, conversationId);
  const { data, error } = await tableClient()
    .from(TABLE)
    .select(COLUMNS)
    .eq("conversation_type", kind)
    .eq("conversation_id", conversationId)
    .maybeSingle();
  if (error) throw error;
  return data ? mapRow(data) : null;
}

/** Save the signed-in user's position; RLS prevents writing another user's row. */
export async function saveChatReadPosition(
  kind: ChatReadPositionKind,
  conversationId: string,
  lastReadMessageId: string | null,
  lastReadAt: string | Date = new Date(),
): Promise<void> {
  assertConversation(kind, conversationId);
  if (lastReadMessageId !== null && !lastReadMessageId.trim()) {
    throw new TypeError("既読メッセージIDが不正です");
  }
  const { data, error: authError } = await supabase.auth.getUser();
  if (authError) throw authError;
  if (!data.user) throw new Error("会話既読位置の保存にはログインが必要です");

  const row: ChatReadPositionRow = {
    user_id: data.user.id,
    conversation_type: kind,
    conversation_id: conversationId,
    last_read_message_id: lastReadMessageId,
    last_read_at: normalizeReadAt(lastReadAt),
  };
  const { error } = await tableClient().from(TABLE).upsert(row, { onConflict: CONFLICT_KEY });
  if (error) throw error;
}
