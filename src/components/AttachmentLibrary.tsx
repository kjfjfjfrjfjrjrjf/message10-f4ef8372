import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { FileArchive } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { signedUrl } from "@/lib/data";
import { AttachmentActions } from "@/components/AttachmentActions";

type AttachmentItem = {
  id: string;
  path: string;
  name: string;
  type: string;
  createdAt: string;
  source: "friend" | "group";
};

const PAGE_SIZE = 50;
type AttachmentPage = { items: AttachmentItem[]; hasMore: boolean };

function kind(type: string): "image" | "video" | "audio" | "file" {
  if (type.startsWith("image/")) return "image";
  if (type.startsWith("video/")) return "video";
  if (type.startsWith("audio/")) return "audio";
  return "file";
}

export function AttachmentLibrary({ userId }: { userId: string }) {
  const [page, setPage] = useState(0);
  const attachments = useQuery({
    queryKey: ["attachment-library", userId, page],
    queryFn: async (): Promise<AttachmentPage> => {
      const from = page * PAGE_SIZE;
      const to = from + PAGE_SIZE - 1;
      const [messages, groupMessages] = await Promise.all([
        supabase
          .from("messages")
          .select("id, image_path, file_name, file_type, created_at")
          .or(`sender_id.eq.${userId},receiver_id.eq.${userId}`)
          .not("image_path", "is", null)
          .order("created_at", { ascending: false })
          .range(from, to),
        supabase
          .from("group_messages")
          .select("id, image_path, file_name, file_type, created_at")
          .not("image_path", "is", null)
          .order("created_at", { ascending: false })
          .range(from, to),
      ]);
      const rows = [
        ...(messages.data ?? []).map((row) => ({ ...row, source: "friend" as const })),
        ...(groupMessages.data ?? []).map((row) => ({ ...row, source: "group" as const })),
      ]
        .filter((row): row is typeof row & { image_path: string } => Boolean(row.image_path))
        .sort((a, b) => b.created_at.localeCompare(a.created_at));
      const urls = await Promise.all(rows.map((row) => signedUrl("chat-images", row.image_path)));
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
                },
              ]
            : [],
        ),
        hasMore:
          (messages.data?.length ?? 0) === PAGE_SIZE ||
          (groupMessages.data?.length ?? 0) === PAGE_SIZE,
      };
    },
    // Keep only the active page in React Query memory when navigating through a large library.
    gcTime: 0,
  });

  const pageHasMore = attachments.data?.hasMore ?? false;

  return (
    <section className="rounded-3xl bg-card p-6 shadow-soft">
      <div className="flex items-center gap-2">
        <FileArchive className="h-5 w-5 text-primary" />
        <h2 className="font-bold">添付ファイル管理</h2>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        全件をページ単位で表示します。写真本体は一覧に保存せず、表示中のページだけを読み込みます。
      </p>
      {attachments.isPending && <p className="mt-4 text-sm text-muted-foreground">読み込み中…</p>}
      {attachments.isError && (
        <p className="mt-4 text-sm text-destructive">添付ファイルを取得できませんでした。</p>
      )}
      {attachments.data?.items.length === 0 && (
        <p className="mt-4 text-sm text-muted-foreground">添付ファイルはありません。</p>
      )}
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {attachments.data?.items.map((item) => (
          <div key={item.id} className="min-w-0 rounded-2xl border p-3">
            <div className="mb-2 flex items-center gap-2">
              {item.type.startsWith("image/") ? (
                <img
                  src={item.path}
                  alt={item.name}
                  className="h-16 w-16 rounded-lg object-cover"
                  loading="lazy"
                  decoding="async"
                />
              ) : (
                <div className="flex h-16 w-16 items-center justify-center rounded-lg bg-muted text-xs text-muted-foreground">
                  {kind(item.type)}
                </div>
              )}
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{item.name}</p>
                <time className="text-xs text-muted-foreground">
                  {new Date(item.createdAt).toLocaleString("ja-JP")}
                </time>
              </div>
            </div>
            <AttachmentActions url={item.path} name={item.name} kind={kind(item.type)}>
              <span className="sr-only">{item.name}</span>
            </AttachmentActions>
          </div>
        ))}
      </div>
      {(page > 0 || pageHasMore) && (
        <div className="mt-4 flex items-center justify-between gap-3">
          <button
            type="button"
            className="rounded-xl border px-3 py-2 text-sm disabled:opacity-50"
            disabled={page === 0 || attachments.isFetching}
            onClick={() => setPage((current) => Math.max(0, current - 1))}
          >
            前のページ
          </button>
          <span className="text-xs text-muted-foreground">{page + 1}ページ目</span>
          <button
            type="button"
            className="rounded-xl border px-3 py-2 text-sm disabled:opacity-50"
            disabled={!pageHasMore || attachments.isFetching}
            onClick={() => setPage((current) => current + 1)}
          >
            次のページ
          </button>
        </div>
      )}
    </section>
  );
}
