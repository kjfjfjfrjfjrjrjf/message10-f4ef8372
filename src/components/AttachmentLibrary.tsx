import { useQuery } from "@tanstack/react-query";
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

function kind(type: string): "image" | "video" | "audio" | "file" {
  if (type.startsWith("image/")) return "image";
  if (type.startsWith("video/")) return "video";
  if (type.startsWith("audio/")) return "audio";
  return "file";
}

export function AttachmentLibrary({ userId }: { userId: string }) {
  const attachments = useQuery({
    queryKey: ["attachment-library", userId],
    queryFn: async (): Promise<AttachmentItem[]> => {
      const [messages, groupMessages] = await Promise.all([
        supabase
          .from("messages")
          .select("id, image_path, file_name, file_type, created_at")
          .or(`sender_id.eq.${userId},receiver_id.eq.${userId}`)
          .not("image_path", "is", null)
          .order("created_at", { ascending: false })
          .limit(100),
        supabase
          .from("group_messages")
          .select("id, image_path, file_name, file_type, created_at")
          .not("image_path", "is", null)
          .order("created_at", { ascending: false })
          .limit(100),
      ]);
      const rows = [
        ...(messages.data ?? []).map((row) => ({ ...row, source: "friend" as const })),
        ...(groupMessages.data ?? []).map((row) => ({ ...row, source: "group" as const })),
      ]
        .filter((row): row is typeof row & { image_path: string } => Boolean(row.image_path))
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .slice(0, 100);
      const urls = await Promise.all(rows.map((row) => signedUrl("chat-images", row.image_path)));
      return rows.flatMap((row, index) =>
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
      );
    },
  });

  return (
    <section className="rounded-3xl bg-card p-6 shadow-soft">
      <div className="flex items-center gap-2">
        <FileArchive className="h-5 w-5 text-primary" />
        <h2 className="font-bold">添付ファイル管理</h2>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        最近のチャット添付をまとめて保存・コピー・ダウンロードできます。
      </p>
      {attachments.isPending && <p className="mt-4 text-sm text-muted-foreground">読み込み中…</p>}
      {attachments.isError && (
        <p className="mt-4 text-sm text-destructive">添付ファイルを取得できませんでした。</p>
      )}
      {attachments.data?.length === 0 && (
        <p className="mt-4 text-sm text-muted-foreground">添付ファイルはありません。</p>
      )}
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {attachments.data?.map((item) => (
          <div key={item.id} className="min-w-0 rounded-2xl border p-3">
            <div className="mb-2 flex items-center gap-2">
              {item.type.startsWith("image/") ? (
                <img
                  src={item.path}
                  alt={item.name}
                  className="h-16 w-16 rounded-lg object-cover"
                  loading="lazy"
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
    </section>
  );
}
