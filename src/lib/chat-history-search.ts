import { supabase } from "@/integrations/supabase/client";

export type HistorySearchFilters = {
  term?: string;
  senderId?: string;
  fromDay?: string;
  toDay?: string;
  attachmentKind?: "image" | "video" | "audio" | "file";
};

export type HistorySearchMessage = {
  id: string;
  sender_id: string;
  body: string;
  created_at: string;
  image_path?: string | null;
  file_name?: string | null;
  file_type?: string | null;
  file_size?: number | null;
  deleted_at?: string | null;
};

export type HistorySearchPage = {
  messages: HistorySearchMessage[];
  total: number;
  hasMore: boolean;
};

export const HISTORY_SEARCH_PAGE_SIZE = 30;
export const OTHER_ATTACHMENT_TYPE_FILTER =
  "file_type.is.null,and(file_type.not.like.image/%,file_type.not.like.video/%,file_type.not.like.audio/%)";

/** Escape SQL LIKE metacharacters so a search term is treated literally. */
export function escapeLikeTerm(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

function dateBoundary(day: string, nextDay = false): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const parts = day.split("-").map(Number);
  const year = parts[0];
  const month = parts[1];
  const date = parts[2];
  if (year === undefined || month === undefined || date === undefined) return null;
  const parsed = new Date(year, month - 1, date + (nextDay ? 1 : 0));
  if (
    !Number.isFinite(parsed.getTime()) ||
    (!nextDay &&
      (parsed.getFullYear() !== year ||
        parsed.getMonth() !== month - 1 ||
        parsed.getDate() !== date))
  )
    return null;
  return parsed.toISOString();
}

export function normalizeHistoryFilters(filters: HistorySearchFilters): HistorySearchFilters {
  const term = filters.term?.trim().slice(0, 100) ?? "";
  const senderId = filters.senderId?.trim();
  const fromDay = filters.fromDay && dateBoundary(filters.fromDay) ? filters.fromDay : undefined;
  const toDay = filters.toDay && dateBoundary(filters.toDay, true) ? filters.toDay : undefined;
  return {
    ...(term ? { term } : {}),
    ...(senderId ? { senderId } : {}),
    ...(fromDay ? { fromDay } : {}),
    ...(toDay ? { toDay } : {}),
    ...(filters.attachmentKind ? { attachmentKind: filters.attachmentKind } : {}),
  };
}

function hasCriteria(filters: HistorySearchFilters): boolean {
  return !!(
    filters.term ||
    filters.senderId ||
    filters.fromDay ||
    filters.toDay ||
    filters.attachmentKind
  );
}

type RawSearchResult = {
  data: unknown[] | null;
  error: { message: string } | null;
  count: number | null;
};

function pageFromResult(result: RawSearchResult, offset: number): HistorySearchPage {
  if (result.error) throw new Error(result.error.message);
  const start = Math.max(0, Math.floor(offset));
  const messages = (result.data ?? []) as HistorySearchMessage[];
  const total = result.count ?? start + messages.length;
  return { messages, total, hasMore: start + messages.length < total };
}

function paging(offset: number) {
  const start = Math.max(0, Math.floor(offset));
  return { from: start, to: start + HISTORY_SEARCH_PAGE_SIZE - 1 };
}

function searchPattern(filters: HistorySearchFilters) {
  return filters.term ? `%${escapeLikeTerm(filters.term)}%` : null;
}

/** Search the authenticated viewer's entire direct conversation, not only loaded messages. */
export async function searchFriendHistory(
  myId: string,
  friendId: string,
  rawFilters: HistorySearchFilters,
  offset = 0,
): Promise<HistorySearchPage> {
  const filters = normalizeHistoryFilters(rawFilters);
  if (!hasCriteria(filters)) return { messages: [], total: 0, hasMore: false };
  const page = paging(offset);
  let query = supabase
    .from("messages")
    .select(
      "id, sender_id, body, created_at, image_path, file_name, file_type, file_size, deleted_at",
      {
        count: "exact",
      },
    )
    .or(
      `and(sender_id.eq.${myId},receiver_id.eq.${friendId}),and(sender_id.eq.${friendId},receiver_id.eq.${myId})`,
    );
  const pattern = searchPattern(filters);
  if (pattern) query = query.ilike("body", pattern);
  if (filters.senderId) query = query.eq("sender_id", filters.senderId);
  if (filters.attachmentKind) {
    query = query.not("image_path", "is", null);
    if (filters.attachmentKind === "file") {
      query = query.or(OTHER_ATTACHMENT_TYPE_FILTER);
    } else {
      query = query.like("file_type", `${filters.attachmentKind}/%`);
    }
  }
  if (filters.fromDay) {
    const from = dateBoundary(filters.fromDay);
    if (from) query = query.gte("created_at", from);
  }
  if (filters.toDay) {
    const to = dateBoundary(filters.toDay, true);
    if (to) query = query.lt("created_at", to);
  }
  const result = await query.order("created_at", { ascending: false }).range(page.from, page.to);
  return pageFromResult(result, page.from);
}

/** Search all group history; Supabase RLS continues to enforce group membership. */
export async function searchGroupHistory(
  groupId: string,
  rawFilters: HistorySearchFilters,
  offset = 0,
): Promise<HistorySearchPage> {
  const filters = normalizeHistoryFilters(rawFilters);
  if (!hasCriteria(filters)) return { messages: [], total: 0, hasMore: false };
  const page = paging(offset);
  let query = supabase
    .from("group_messages")
    .select(
      "id, sender_id, body, created_at, image_path, file_name, file_type, file_size, deleted_at",
      {
        count: "exact",
      },
    )
    .eq("group_id", groupId)
    .not("body", "like", "[[soratalk:note:v1]]%")
    .not("body", "like", "[[soratalk:album:v1]]%");
  const pattern = searchPattern(filters);
  if (pattern) query = query.ilike("body", pattern);
  if (filters.senderId) query = query.eq("sender_id", filters.senderId);
  if (filters.attachmentKind) {
    query = query.not("image_path", "is", null);
    if (filters.attachmentKind === "file") {
      query = query.or(OTHER_ATTACHMENT_TYPE_FILTER);
    } else {
      query = query.like("file_type", `${filters.attachmentKind}/%`);
    }
  }
  if (filters.fromDay) {
    const from = dateBoundary(filters.fromDay);
    if (from) query = query.gte("created_at", from);
  }
  if (filters.toDay) {
    const to = dateBoundary(filters.toDay, true);
    if (to) query = query.lt("created_at", to);
  }
  const result = await query.order("created_at", { ascending: false }).range(page.from, page.to);
  return pageFromResult(result, page.from);
}
