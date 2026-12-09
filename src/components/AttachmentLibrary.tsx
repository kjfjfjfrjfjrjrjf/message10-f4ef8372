import { useQuery } from "@tanstack/react-query";
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileArchive,
  Link2,
  Pin,
  Star,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { CHAT_IMAGE_2K, getGroups, signedUrl } from "@/lib/data";
import { AttachmentActions } from "@/components/AttachmentActions";
import { ImageLightbox } from "@/components/ImageLightbox";
import { extractSharedLinks } from "@/lib/shared-links";

type AttachmentItem = {
  id: string;
  path: string;
  name: string;
  type: string;
  createdAt: string;
  source: "friend" | "group";
  conversationId: string;
  conversationName: string;
};

type MessageSource = "friend" | "group";
type MessageCursor = { id: string; createdAt: string; source: MessageSource };
type MergeableMessage = { id: string; created_at: string; source: MessageSource };
type AttachmentPage = { items: AttachmentItem[]; hasMore: boolean; cursor: MessageCursor | null };

const PAGE_SIZE = 50;
const SHARED_LINK_PAGE_SIZE = 25;
const MAX_SHARED_LINK_MESSAGES = 50_000;

function compareNewestFirst(a: MergeableMessage, b: MergeableMessage): number {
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

function applyAfterMessageCursor<Query>(
  query: Query,
  source: MessageSource,
  cursor: MessageCursor | null,
) {
  if (!cursor) return query;
  const builder = query as {
    lt: (column: string, value: string) => Query;
    lte: (column: string, value: string) => Query;
    or: (filters: string) => Query;
  };
  if (source === "group" && cursor.source === "friend") {
    return builder.lte("created_at", cursor.createdAt);
  }
  if (source === "friend" && cursor.source === "group") {
    return builder.lt("created_at", cursor.createdAt);
  }
  return builder.or(
    `created_at.lt.${cursor.createdAt},and(created_at.eq.${cursor.createdAt},id.lt.${cursor.id})`,
  );
}

function kind(type: string): "image" | "video" | "audio" | "file" {
  if (type.startsWith("image/")) return "image";
  if (type.startsWith("video/")) return "video";
  if (type.startsWith("audio/")) return "audio";
  return "file";
}

function kindLabel(type: string): string {
  if (type.startsWith("image/")) return "写真";
  if (type.startsWith("video/")) return "動画";
  if (type.startsWith("audio/")) return "音声";
  if (type === "application/zip" || type === "application/x-zip-compressed") return "ZIP";
  return "ファイル";
}

function readIds(key: string): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? "[]");
    return new Set(
      Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : [],
    );
  } catch {
    return new Set();
  }
}

function writeIds(key: string, ids: Set<string>) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(key, JSON.stringify([...ids]));
  } catch {
    // Favorites are an enhancement; storage restrictions must not break attachment browsing.
  }
}

function AttachmentCard({
  item,
  favorite,
  pin,
  onToggle,
}: {
  item: AttachmentItem;
  favorite: boolean;
  pin: boolean;
  onToggle: (id: string, type: "favorite" | "pin") => void;
}) {
  const cardRef = useRef<HTMLDivElement>(null);
  const [nearViewport, setNearViewport] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  useEffect(() => {
    if (!("IntersectionObserver" in window)) {
      setNearViewport(true);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry) setNearViewport(entry.isIntersecting);
      },
      { rootMargin: "200px 0px", threshold: 0 },
    );
    const node = cardRef.current;
    if (node) observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={cardRef}
      className="min-w-0 rounded-2xl border p-3"
      style={{ contentVisibility: "auto", containIntrinsicSize: "88px" }}
    >
      <div className="mb-2 flex items-center gap-2">
        {item.type.startsWith("image/") ? (
          nearViewport ? (
            <img
              src={item.path}
              alt={item.name}
              onClick={() => setLightboxOpen(true)}
              className="h-16 w-16 rounded-lg object-cover"
              loading="eager"
              decoding="async"
              fetchPriority="auto"
            />
          ) : (
            <div className="h-16 w-16 rounded-lg bg-muted" aria-label="画面外の画像は一時非表示" />
          )
        ) : (
          <div className="flex h-16 w-16 items-center justify-center rounded-lg bg-muted text-xs text-muted-foreground">
            {kindLabel(item.type)}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{item.name}</p>
          <p className="text-xs text-muted-foreground">
            {kindLabel(item.type)}・
            {attachmentConversationLabel(item.source, item.conversationName)}
          </p>
          <time className="text-xs text-muted-foreground">
            共有日時: {new Date(item.createdAt).toLocaleString("ja-JP")}
          </time>
        </div>
        <div className="flex shrink-0 gap-1">
          <button
            type="button"
            className={`rounded-lg p-1.5 ${favorite ? "text-yellow-500" : "text-muted-foreground"}`}
            onClick={() => onToggle(item.id, "favorite")}
            aria-label={favorite ? "お気に入りから外す" : "お気に入りに追加"}
            title={favorite ? "お気に入りから外す" : "お気に入り"}
          >
            <Star className="h-4 w-4" fill={favorite ? "currentColor" : "none"} />
          </button>
          <button
            type="button"
            className={`rounded-lg p-1.5 ${pin ? "text-primary" : "text-muted-foreground"}`}
            onClick={() => onToggle(item.id, "pin")}
            aria-label={pin ? "ピン留めを外す" : "ピン留め"}
            title={pin ? "ピン留めを外す" : "ピン留め"}
          >
            <Pin className="h-4 w-4" fill={pin ? "currentColor" : "none"} />
          </button>
        </div>
      </div>
      <AttachmentActions
        url={item.path}
        name={item.name}
        kind={kind(item.type)}
        mimeType={item.type}
      >
        <span className="sr-only">{item.name}</span>
      </AttachmentActions>
      {lightboxOpen && kind(item.type) === "image" && (
        <ImageLightbox url={item.path} name={item.name} onClose={() => setLightboxOpen(false)} />
      )}
    </div>
  );
}

export function AttachmentLibrary({ userId }: { userId: string }) {
  const [page, setPage] = useState(0);
  const [pageCursors, setPageCursors] = useState<Record<number, MessageCursor | null>>({ 0: null });
  const [atTop, setAtTop] = useState(true);
  const [atBottom, setAtBottom] = useState(false);
  const [favorites, setFavorites] = useState<Set<string>>(() =>
    readIds(`attachment-favorites:${userId}`),
  );
  const [pinned, setPinned] = useState<Set<string>>(() => readIds(`attachment-pins:${userId}`));
  const topRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const pageCursor = pageCursors[page] ?? null;
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const groups = useQuery({
    queryKey: ["attachment-library-groups", userId],
    queryFn: () => getGroups(userId),
    gcTime: 0,
  });
  const attachments = useQuery({
    queryKey: ["attachment-library", userId, page, pageCursor],
    queryFn: async (): Promise<AttachmentPage> => {
      const to = PAGE_SIZE;
      let friendQuery = supabase
        .from("messages")
        .select("id, image_path, file_name, file_type, created_at, sender_id, receiver_id")
        .or(`sender_id.eq.${userId},receiver_id.eq.${userId}`)
        .not("image_path", "is", null);
      let groupQuery = supabase
        .from("group_messages")
        .select("id, image_path, file_name, file_type, created_at, group_id")
        .not("image_path", "is", null);
      friendQuery = applyAfterMessageCursor(friendQuery, "friend", pageCursor);
      groupQuery = applyAfterMessageCursor(groupQuery, "group", pageCursor);
      const [messages, groupMessages] = await Promise.all([
        friendQuery
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
          .range(0, to),
        groupQuery
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
          .range(0, to),
      ]);
      if (messages.error) throw messages.error;
      if (groupMessages.error) throw groupMessages.error;
      const pageRows = mergeNewestFirstPage(
        (messages.data ?? []).map((row) => ({ ...row, source: "friend" as const })),
        (groupMessages.data ?? []).map((row) => ({ ...row, source: "group" as const })),
        PAGE_SIZE,
      );
      const rows = pageRows.rows.filter((row): row is typeof row & { image_path: string } =>
        Boolean(row.image_path),
      );
      const friendIds = [
        ...new Set(
          rows.flatMap((row) =>
            row.source === "friend"
              ? [row.sender_id === userId ? row.receiver_id : row.sender_id]
              : [],
          ),
        ),
      ];
      const profileResult = friendIds.length
        ? await supabase.from("profiles").select("id, display_name").in("id", friendIds)
        : { data: [], error: null };
      const profileNames = new Map(
        (profileResult.data ?? []).map((profile) => [profile.id, profile.display_name]),
      );
      const urls = await Promise.all(
        rows.map((row) =>
          signedUrl(
            "chat-images",
            row.image_path,
            row.file_type?.startsWith("image/") ? CHAT_IMAGE_2K : undefined,
          ),
        ),
      );
      return {
        items: rows.flatMap((row, index) =>
          urls[index]
            ? [
                {
                  id: `${row.source}:${row.id}`,
                  path: urls[index]!,
                  name: row.file_name ?? "添付ファイル",
                  type: row.file_type ?? "application/octet-stream",
                  createdAt: row.created_at,
                  source: row.source,
                  conversationId:
                    row.source === "friend"
                      ? row.sender_id === userId
                        ? row.receiver_id
                        : row.sender_id
                      : row.group_id,
                  conversationName:
                    row.source === "friend"
                      ? `${profileNames.get(row.sender_id === userId ? row.receiver_id : row.sender_id) ?? "相手不明"}さんとの会話`
                      : row.group_id,
                },
              ]
            : [],
        ),
        hasMore: pageRows.hasMore,
        cursor: pageRows.cursor,
      };
    },
    gcTime: 0,
  });

  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry) setAtTop(entry.isIntersecting);
      },
      {
        threshold: 0.95,
      },
    );
    const node = topRef.current;
    if (node) observer.observe(node);
    return () => observer.disconnect();
  }, [page]);

  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry) setAtBottom(entry.isIntersecting);
      },
      {
        threshold: 0.95,
      },
    );
    const node = bottomRef.current;
    if (node) observer.observe(node);
    return () => observer.disconnect();
  }, [page, attachments.data?.items.length]);

  const pageHasMore = attachments.data?.hasMore ?? false;
  const favoriteKey = `attachment-favorites:${userId}`;
  const pinKey = `attachment-pins:${userId}`;
  const toggleId = (id: string, type: "favorite" | "pin") => {
    const key = type === "favorite" ? favoriteKey : pinKey;
    const setter = type === "favorite" ? setFavorites : setPinned;
    setter((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      writeIds(key, next);
      return next;
    });
  };
  const filteredItems = filterAttachmentsByGroup(attachments.data?.items ?? [], selectedGroupId);
  const groupNames = new Map((groups.data ?? []).map((group) => [group.id, group.name]));

  return (
    <section className="rounded-3xl bg-card p-6 shadow-soft">
      <div ref={topRef} className="h-px" aria-hidden="true" />
      <div className="flex items-center gap-2">
        <FileArchive className="h-5 w-5 text-primary" />
        <h2 className="font-bold">添付ファイル管理</h2>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        個人・グループの添付を新しい順にページ表示します。グループ絞り込みの対象は現在のページ内です。写真本体は表示中のページだけを読み込みます。
      </p>
      <label className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        グループで絞り込み
        <select
          aria-label="グループで絞り込み"
          className="min-w-48 rounded-xl border bg-background px-3 py-2"
          value={selectedGroupId ?? ""}
          onChange={(event) => setSelectedGroupId(event.target.value || null)}
        >
          <option value="">すべての会話</option>
          {(groups.data ?? []).map((group) => (
            <option key={group.id} value={group.id}>
              {group.name}
            </option>
          ))}
        </select>
      </label>
      {atTop && page > 0 && (
        <button
          type="button"
          className="mt-3 flex w-full items-center justify-center rounded-xl border py-2 text-sm hover:bg-muted disabled:opacity-50"
          disabled={attachments.isFetching}
          onClick={() => setPage((current) => Math.max(0, current - 1))}
          aria-label="前のページへ移動"
        >
          <ChevronLeft className="h-4 w-4" /> 前のページ
        </button>
      )}
      {attachments.isPending && <p className="mt-4 text-sm text-muted-foreground">読み込み中…</p>}
      {attachments.isError && (
        <p className="mt-4 text-sm text-destructive">添付ファイルを取得できませんでした。</p>
      )}
      {attachments.data && filteredItems.length === 0 && (
        <p className="mt-4 text-sm text-muted-foreground">
          {selectedGroupId && attachments.data.items.length > 0
            ? "このページには選択したグループの添付ファイルはありません。前後のページも確認してください。"
            : "添付ファイルはありません。"}
        </p>
      )}
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {filteredItems.map((item) => (
          <AttachmentCard
            key={item.id}
            item={{
              ...item,
              conversationName:
                item.source === "group"
                  ? (groupNames.get(item.conversationId) ?? "グループ名不明")
                  : item.conversationName,
            }}
            favorite={favorites.has(item.id)}
            pin={pinned.has(item.id)}
            onToggle={toggleId}
          />
        ))}
      </div>
      <div ref={bottomRef} className="h-px" aria-hidden="true" />
      {atBottom && pageHasMore && (
        <button
          type="button"
          className="mt-3 flex w-full items-center justify-center rounded-xl border py-2 text-sm hover:bg-muted disabled:opacity-50"
          disabled={attachments.isFetching}
          onClick={() => {
            if (attachments.data?.cursor) {
              setPageCursors((current) => ({ ...current, [page + 1]: attachments.data!.cursor }));
              setPage((current) => current + 1);
            }
          }}
          aria-label="次のページへ移動"
        >
          次のページ <ChevronRight className="h-4 w-4" />
        </button>
      )}
      <div className="mt-3 text-center text-xs text-muted-foreground">{page + 1}ページ目</div>
      <SharedLinksSection userId={userId} />
    </section>
  );
}

type SharedLinkItem = {
  id: string;
  url: string;
  createdAt: string;
  source: "friend" | "group";
};

type SharedLinkSnapshot = {
  friendCreatedAt: string;
  groupCreatedAt: string;
};
type SharedLinkCursor = MessageCursor & { friendCount: number; groupCount: number };

function SharedLinksSection({ userId }: { userId: string }) {
  const [page, setPage] = useState(0);
  const [pageCursors, setPageCursors] = useState<Record<number, SharedLinkCursor | null>>({
    0: null,
  });
  const [snapshot, setSnapshot] = useState<SharedLinkSnapshot | null>(null);
  const pageCursor = pageCursors[page] ?? null;
  const links = useQuery({
    queryKey: ["shared-link-library", userId, page, pageCursor, snapshot],
    queryFn: async (): Promise<{
      items: SharedLinkItem[];
      hasMore: boolean;
      snapshot: SharedLinkSnapshot;
      limitReached: boolean;
      cursor: SharedLinkCursor | null;
    }> => {
      const size = SHARED_LINK_PAGE_SIZE;
      const friendCount = pageCursor?.friendCount ?? 0;
      const groupCount = pageCursor?.groupCount ?? 0;
      const friendLimit = Math.min(size + 1, MAX_SHARED_LINK_MESSAGES - friendCount);
      const groupLimit = Math.min(size + 1, MAX_SHARED_LINK_MESSAGES - groupCount);
      let friendQuery = supabase
        .from("messages")
        .select("id, body, created_at")
        .or(`sender_id.eq.${userId},receiver_id.eq.${userId}`);
      if (snapshot) friendQuery = friendQuery.lte("created_at", snapshot.friendCreatedAt);
      let groupQuery = supabase.from("group_messages").select("id, body, created_at");
      if (snapshot) groupQuery = groupQuery.lte("created_at", snapshot.groupCreatedAt);
      friendQuery = applyAfterMessageCursor(friendQuery, "friend", pageCursor);
      groupQuery = applyAfterMessageCursor(groupQuery, "group", pageCursor);
      const [messages, groupMessages] = await Promise.all([
        friendLimit > 0
          ? friendQuery
              .order("created_at", { ascending: false })
              .order("id", { ascending: false })
              .range(0, friendLimit - 1)
          : Promise.resolve({ data: [], error: null }),
        groupLimit > 0
          ? groupQuery
              .order("created_at", { ascending: false })
              .order("id", { ascending: false })
              .range(0, groupLimit - 1)
          : Promise.resolve({ data: [], error: null }),
      ]);
      if (messages.error) throw messages.error;
      if (groupMessages.error) throw groupMessages.error;
      const pageRows = mergeNewestFirstPage(
        (messages.data ?? []).map((row) => ({ ...row, source: "friend" as const })),
        (groupMessages.data ?? []).map((row) => ({ ...row, source: "group" as const })),
        size,
      );
      const items = pageRows.rows.flatMap((row) =>
        extractSharedLinks(row.body).map((url, index) => ({
          id: `${row.source}:${row.id}:${index}`,
          url,
          createdAt: row.created_at,
          source: row.source,
        })),
      );
      const nextSnapshot = snapshot ?? {
        friendCreatedAt: messages.data?.[0]?.created_at ?? new Date().toISOString(),
        groupCreatedAt: groupMessages.data?.[0]?.created_at ?? new Date().toISOString(),
      };
      const hasMoreRows = pageRows.hasMore;
      const friendRowsCount = pageRows.rows.filter((row) => row.source === "friend").length;
      const groupRowsCount = pageRows.rows.length - friendRowsCount;
      const nextCursor = pageRows.cursor
        ? {
            ...pageRows.cursor,
            friendCount: friendCount + friendRowsCount,
            groupCount: groupCount + groupRowsCount,
          }
        : null;
      const lastPage = Math.ceil((MAX_SHARED_LINK_MESSAGES * 2) / size) - 1;
      return {
        items,
        hasMore: hasMoreRows && page < lastPage,
        snapshot: nextSnapshot,
        limitReached:
          friendCount + friendRowsCount >= MAX_SHARED_LINK_MESSAGES ||
          groupCount + groupRowsCount >= MAX_SHARED_LINK_MESSAGES ||
          (hasMoreRows && page >= lastPage),
        cursor: nextCursor,
      };
    },
    gcTime: 0,
  });

  return (
    <div className="mt-8 border-t pt-5">
      <div className="flex items-center gap-2">
        <Link2 className="h-5 w-5 text-primary" />
        <h3 className="font-bold">共有リンク</h3>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        個人・グループのメッセージ本文からリンクを抽出します。メッセージの閲覧権限はそのまま適用されます。
      </p>
      {links.isPending && <p className="mt-3 text-sm text-muted-foreground">読み込み中…</p>}
      {links.isError && (
        <p className="mt-3 text-sm text-destructive">共有リンクを取得できませんでした。</p>
      )}
      {links.data?.items.length === 0 && (
        <p className="mt-3 text-sm text-muted-foreground">
          {links.data.hasMore
            ? "このページには共有リンクがありません。次のページも確認してください。"
            : "共有リンクはありません。"}
        </p>
      )}
      {links.data?.items.length ? (
        <ul className="mt-3 space-y-2">
          {links.data.items.map((item) => (
            <li key={item.id} className="flex min-w-0 items-center gap-2 rounded-xl border p-3">
              <ExternalLink className="h-4 w-4 shrink-0 text-muted-foreground" />
              <a
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                className="min-w-0 flex-1 break-all text-sm text-primary underline-offset-4 hover:underline"
              >
                {item.url}
              </a>
              <span className="shrink-0 text-xs text-muted-foreground">
                {item.source === "friend" ? "フレンド" : "グループ"}・
                {new Date(item.createdAt).toLocaleString("ja-JP")}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="mt-3 flex justify-between gap-2">
        <button
          type="button"
          className="flex items-center rounded-xl border px-3 py-2 text-sm hover:bg-muted disabled:opacity-50"
          disabled={page === 0 || links.isFetching}
          onClick={() => setPage((current) => Math.max(0, current - 1))}
          aria-label="共有リンクの前のページ"
        >
          <ChevronLeft className="h-4 w-4" /> 前へ
        </button>
        <span className="self-center text-xs text-muted-foreground">{page + 1}ページ目</span>
        <button
          type="button"
          className="flex items-center rounded-xl border px-3 py-2 text-sm hover:bg-muted disabled:opacity-50"
          disabled={!links.data?.hasMore || links.isFetching}
          onClick={() => {
            if (!links.data?.cursor) return;
            if (!snapshot) setSnapshot(links.data.snapshot);
            setPageCursors((current) => ({ ...current, [page + 1]: links.data!.cursor }));
            setPage((current) => current + 1);
          }}
          aria-label="共有リンクの次のページ"
        >
          次へ <ChevronRight className="h-4 w-4" />
        </button>
      </div>
      {links.data?.limitReached && (
        <p className="mt-2 text-center text-xs text-muted-foreground">
          1回の一覧表示は個人・グループそれぞれ5万件までです。
        </p>
      )}
    </div>
  );
}
