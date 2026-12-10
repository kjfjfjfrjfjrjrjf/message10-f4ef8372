import { useQuery } from "@tanstack/react-query";
import { ImagePlus, Images, LoaderCircle } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { decodeAlbumMetadata, encodeAlbumMetadata } from "@/lib/group-board";
import { FILE_MAX_BYTES, shrinkPhoto, uploadChatFile } from "@/lib/chat-media";
import { CHAT_IMAGE_8K, IMAGE_TYPES, signedUrl } from "@/lib/data";
import { notifyEvent } from "@/lib/notify.functions";

type Photo = {
  id: string;
  albumId: string;
  albumName: string;
  caption: string;
  path: string;
  name: string;
  url: string | null;
  createdAt: string;
};

async function loadPhotos(userId: string, friendId: string): Promise<Photo[]> {
  const { data, error } = await supabase
    .from("messages")
    .select("id, body, image_path, file_name, created_at")
    .or(
      `and(sender_id.eq.${userId},receiver_id.eq.${friendId}),and(sender_id.eq.${friendId},receiver_id.eq.${userId})`,
    )
    .not("image_path", "is", null)
    .like("body", "[[soratalk:album:v1]]%")
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) throw error;
  const rows = (data ?? []).flatMap((row): Omit<Photo, "url">[] => {
    const metadata = decodeAlbumMetadata(row.body);
    if (!metadata || !row.image_path) return [];
    return [
      {
        id: row.id,
        albumId: metadata.albumId,
        albumName: metadata.albumName,
        caption: metadata.caption,
        path: row.image_path,
        name: row.file_name ?? "写真",
        createdAt: row.created_at,
      },
    ];
  });
  const urls = await Promise.all(
    rows.map((row) => signedUrl("chat-images", row.path, CHAT_IMAGE_8K)),
  );
  return rows.map((row, index) => ({ ...row, url: urls[index] ?? null }));
}

export function FriendAlbumDialog({
  userId,
  friendId,
  friendName,
}: {
  userId: string;
  friendId: string;
  friendName: string;
}) {
  const [open, setOpen] = useState(false);
  const [albumName, setAlbumName] = useState("");
  const [caption, setCaption] = useState("");
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const photos = useQuery({
    queryKey: ["friend-album", userId, friendId],
    queryFn: () => loadPhotos(userId, friendId),
    enabled: open,
    refetchInterval: open ? 5000 : false,
  });

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const input = form.elements.namedItem("friend-album-photo");
    const file = input instanceof HTMLInputElement ? input.files?.[0] : undefined;
    const cleanName = albumName.trim();
    if (!file || !cleanName) {
      toast.error("アルバム名と写真を指定してください");
      return;
    }
    if (!IMAGE_TYPES.includes(file.type) || file.size <= 0 || file.size > FILE_MAX_BYTES) {
      toast.error("対応する画像ファイルを選択してください（5GB以下）");
      return;
    }
    if (Array.from(file.name).length > 255) {
      toast.error("ファイル名は255文字以内にしてください");
      return;
    }
    const albumId = (photos.data ?? []).find((photo) => photo.albumName === cleanName)?.albumId;
    const body = encodeAlbumMetadata({
      albumId: albumId ?? crypto.randomUUID(),
      albumName: cleanName,
      caption: caption.trim(),
    });
    if (!body) {
      toast.error("アルバム名またはコメントが長すぎます");
      return;
    }

    setUploading(true);
    setProgress(0);
    const path = `${userId}/${friendId}/${crypto.randomUUID()}`;
    let uploaded = false;
    try {
      const photo = await shrinkPhoto(file);
      if (photo.size > FILE_MAX_BYTES) throw new Error("1つのファイルは5GBまでです");
      await uploadChatFile(photo, path, setProgress, new AbortController().signal);
      uploaded = true;
      const { data, error } = await supabase
        .from("messages")
        .insert({
          sender_id: userId,
          receiver_id: friendId,
          body,
          image_path: path,
          file_name: photo.name,
          file_type: photo.type,
          file_size: photo.size,
        })
        .select("id")
        .single();
      if (error) throw error;
      notifyEvent({ data: { kind: "message", id: data.id } }).catch(() => {});
      await photos.refetch();
      setAlbumName("");
      setCaption("");
      form.reset();
      toast.success("共有アルバムに写真を追加しました");
    } catch (error) {
      if (uploaded) await supabase.storage.from("chat-images").remove([path]);
      toast.error(error instanceof Error ? error.message : "写真を追加できませんでした");
    } finally {
      setUploading(false);
      setProgress(0);
    }
  }

  const albums = new Map<string, { name: string; photos: Photo[] }>();
  for (const photo of photos.data ?? []) {
    const album = albums.get(photo.albumId) ?? { name: photo.albumName, photos: [] };
    album.photos.push(photo);
    albums.set(photo.albumId, album);
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="icon" variant="ghost" aria-label="1対1アルバム" title="アルバム">
          <Images className="h-4 w-4" />
        </Button>
      </DialogTrigger>
      <DialogContent className="flex max-h-[90dvh] flex-col sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>共有アルバム</DialogTitle>
          <DialogDescription>
            「{friendName}」との写真をアカウント間で共有します。
          </DialogDescription>
        </DialogHeader>
        <form className="grid gap-3 rounded-xl border p-3" onSubmit={(event) => void submit(event)}>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-sm">
              アルバム名
              <Input
                value={albumName}
                onChange={(event) => setAlbumName(event.target.value)}
                maxLength={100}
                required
              />
            </label>
            <label className="grid gap-1 text-sm">
              写真（5GBまで）
              <Input
                name="friend-album-photo"
                type="file"
                accept="image/*"
                required
                disabled={uploading}
              />
            </label>
          </div>
          <label className="grid gap-1 text-sm">
            コメント（任意）
            <Textarea
              value={caption}
              onChange={(event) => setCaption(event.target.value)}
              maxLength={800}
              rows={2}
            />
          </label>
          <div className="flex items-center gap-3">
            <Button type="submit" disabled={uploading}>
              {uploading ? (
                <LoaderCircle className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <ImagePlus className="mr-2 h-4 w-4" />
              )}
              {uploading ? `アップロード中 ${progress}%` : "写真を追加"}
            </Button>
          </div>
        </form>
        {photos.isPending && (
          <p role="status" className="text-sm text-muted-foreground">
            読み込み中…
          </p>
        )}
        {photos.isError && (
          <p role="alert" className="text-sm text-destructive">
            アルバムを読み込めませんでした
          </p>
        )}
        {!photos.isPending && !photos.isError && albums.size === 0 && (
          <p className="py-5 text-center text-sm text-muted-foreground">まだ写真はありません</p>
        )}
        <div className="min-h-0 space-y-5 overflow-y-auto">
          {[...albums.entries()].map(([id, album]) => (
            <section key={id}>
              <h3 className="mb-2 font-semibold">{album.name}</h3>
              <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {album.photos.map((photo) => (
                  <li key={photo.id} className="overflow-hidden rounded-xl border bg-card">
                    {photo.url ? (
                      <a href={photo.url} target="_blank" rel="noreferrer">
                        <img
                          src={photo.url}
                          alt={photo.caption || album.name}
                          loading="lazy"
                          className="aspect-square w-full object-cover"
                        />
                      </a>
                    ) : (
                      <div className="flex aspect-square items-center justify-center text-xs text-muted-foreground">
                        画像を表示できません
                      </div>
                    )}
                    <p className="p-2 text-xs text-muted-foreground">
                      {photo.caption || photo.name}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
