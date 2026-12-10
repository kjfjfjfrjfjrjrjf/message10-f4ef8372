import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ImagePlus, LoaderCircle, NotebookPen, Pencil, Plus, Trash2 } from "lucide-react";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { supabase } from "@/integrations/supabase/client";
import { CHAT_IMAGE_8K, IMAGE_TYPES, signedUrl } from "@/lib/data";
import {
  decodeAlbumMetadata,
  decodeNoteEvent,
  encodeAlbumMetadata,
  encodeNoteEvent,
  foldNoteEvents,
  MAX_ALBUM_CAPTION_LENGTH,
  MAX_ALBUM_NAME_LENGTH,
  MAX_NOTE_BODY_LENGTH,
  MAX_NOTE_TITLE_LENGTH,
} from "@/lib/group-board";
import { FILE_MAX_BYTES, shrinkPhoto, uploadChatFile } from "@/lib/chat-media";
import type { AlbumMetadata, Note } from "@/lib/group-board";

type BoardMessage = {
  id: string;
  body: string;
  image_path: string | null;
  file_name: string | null;
  file_type: string | null;
  file_size: number | null;
  sender_id: string;
  created_at: string;
};

type AlbumEntry = {
  id: string;
  metadata: AlbumMetadata;
  imagePath: string;
  fileName: string;
  createdAt: string;
};

const BOARD_PAGE_SIZE = 1000;
const MAX_FILE_NAME_LENGTH = 255;

async function loadBoardMessages(groupId: string): Promise<BoardMessage[]> {
  const rows: BoardMessage[] = [];
  for (let offset = 0; ; offset += BOARD_PAGE_SIZE) {
    const { data, error } = await supabase
      .from("group_messages")
      .select("id, body, image_path, file_name, file_type, file_size, sender_id, created_at")
      .eq("group_id", groupId)
      .is("deleted_at", null)
      .like("body", "[[soratalk:%")
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(offset, offset + BOARD_PAGE_SIZE - 1);
    if (error) throw error;
    const page = (data ?? []) as BoardMessage[];
    rows.push(...page);
    if (page.length < BOARD_PAGE_SIZE) return rows;
  }
}

async function insertBoardEvent(
  groupId: string,
  userId: string,
  body: string,
  extra?: {
    image_path?: string;
    file_name?: string;
    file_type?: string;
    file_size?: number;
  },
) {
  // The client still relies on the existing RLS policies; this guards against stale/mismatched props.
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || authData.user?.id !== userId)
    throw new Error("ログイン状態を確認できませんでした");
  const { error } = await supabase.from("group_messages").insert({
    group_id: groupId,
    sender_id: userId,
    body,
    ...extra,
  });
  if (error) throw error;
}

function getBoardContent(messages: BoardMessage[], groupId: string) {
  const noteEvents = messages.flatMap((message) => {
    const event = decodeNoteEvent(message.body);
    return event ? [event] : [];
  });
  const notes = foldNoteEvents(noteEvents);
  const allowedPrefix = `g/${groupId}/`;
  const albums = messages.flatMap((message): AlbumEntry[] => {
    const metadata = decodeAlbumMetadata(message.body);
    if (
      !metadata ||
      !message.image_path?.startsWith(allowedPrefix) ||
      !message.file_name ||
      message.file_type?.startsWith("image/") !== true
    )
      return [];
    return [
      {
        id: message.id,
        metadata,
        imagePath: message.image_path,
        fileName: message.file_name,
        createdAt: message.created_at,
      },
    ];
  });
  return { notes, albums };
}

function BoardPhoto({ groupId, album }: { groupId: string; album: AlbumEntry }) {
  const photo = useQuery({
    queryKey: ["group-board-photo", groupId, album.imagePath],
    queryFn: () => signedUrl("chat-images", album.imagePath, CHAT_IMAGE_8K),
    staleTime: 45 * 60 * 1000,
  });
  return (
    <li className="overflow-hidden rounded-xl border bg-card">
      <div className="aspect-square bg-muted">
        {photo.data ? (
          <img
            src={photo.data}
            alt={album.metadata.caption || album.metadata.albumName}
            className="h-full w-full object-cover"
            loading="lazy"
            referrerPolicy="no-referrer"
          />
        ) : photo.isError ? (
          <div className="flex h-full items-center justify-center px-4 text-center text-sm text-muted-foreground">
            画像を表示できません
          </div>
        ) : (
          <div
            className="flex h-full items-center justify-center text-muted-foreground"
            aria-label="画像を読み込み中"
          >
            <LoaderCircle className="h-5 w-5 animate-spin" />
          </div>
        )}
      </div>
      <div className="space-y-1 p-3">
        <p className="break-words text-sm font-semibold">{album.metadata.albumName}</p>
        {album.metadata.caption && (
          <p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">
            {album.metadata.caption}
          </p>
        )}
        <p className="break-all text-xs text-muted-foreground">{album.fileName}</p>
        <time className="block text-xs text-muted-foreground" dateTime={album.createdAt}>
          {new Date(album.createdAt).toLocaleDateString("ja-JP")}
        </time>
      </div>
    </li>
  );
}

export function GroupBoardDialog({
  groupId,
  groupName,
  userId,
}: {
  groupId: string;
  groupName: string;
  userId: string;
}) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState("notes");
  const [editingNote, setEditingNote] = useState<Note | null>(null);
  const [noteTitle, setNoteTitle] = useState("");
  const [noteBody, setNoteBody] = useState("");
  const [albumName, setAlbumName] = useState("");
  const [caption, setCaption] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const queryClient = useQueryClient();
  const board = useQuery({
    queryKey: ["group-board", groupId],
    queryFn: () => loadBoardMessages(groupId),
    enabled: open && Boolean(groupId),
  });
  const content = useMemo(() => getBoardContent(board.data ?? [], groupId), [board.data, groupId]);

  useEffect(() => {
    if (!open || !groupId) return;
    const channel = supabase
      .channel(`group-board-${groupId}-${Math.random().toString(36).slice(2)}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "group_messages", filter: `group_id=eq.${groupId}` },
        () => void queryClient.invalidateQueries({ queryKey: ["group-board", groupId] }),
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [open, groupId, queryClient]);

  const saveNote = useMutation({
    mutationFn: async ({
      noteId,
      title,
      body,
    }: {
      noteId: string;
      title: string;
      body: string;
    }) => {
      const encoded = encodeNoteEvent({ type: "upsert", noteId, title, body });
      if (!encoded) throw new Error("タイトルまたは本文が上限を超えています");
      await insertBoardEvent(groupId, userId, encoded);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["group-board", groupId] }),
  });
  const removeNote = useMutation({
    mutationFn: async (noteId: string) => {
      const encoded = encodeNoteEvent({ type: "delete", noteId, tombstone: true });
      if (!encoded) throw new Error("削除データを作成できませんでした");
      await insertBoardEvent(groupId, userId, encoded);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["group-board", groupId] }),
  });

  function resetNoteForm() {
    setEditingNote(null);
    setNoteTitle("");
    setNoteBody("");
  }

  async function submitNote(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const title = noteTitle.trim();
    if (!title) {
      toast.error("タイトルを入力してください");
      return;
    }
    const noteId = editingNote?.noteId ?? crypto.randomUUID();
    try {
      await saveNote.mutateAsync({ noteId, title, body: noteBody });
      resetNoteForm();
      toast.success(editingNote ? "ノートを更新しました" : "ノートを追加しました");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "ノートを保存できませんでした");
    }
  }

  async function deleteNote(noteId: string) {
    if (!window.confirm("このノートを削除しますか？")) return;
    try {
      await removeNote.mutateAsync(noteId);
      if (editingNote?.noteId === noteId) resetNoteForm();
      toast.success("ノートを削除しました");
    } catch {
      toast.error("ノートを削除できませんでした");
    }
  }

  async function submitPhoto(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const input = form.elements.namedItem("album-photo");
    const file = input instanceof HTMLInputElement ? input.files?.[0] : undefined;
    if (!file) {
      toast.error("画像を選択してください");
      return;
    }
    const cleanName = albumName.trim();
    const existingAlbum = content.albums.find((album) => album.metadata.albumName === cleanName);
    const metadata = {
      albumId: existingAlbum?.metadata.albumId ?? crypto.randomUUID(),
      albumName: cleanName,
      caption,
    };
    const encoded = encodeAlbumMetadata(metadata);
    // Validate the original file and encoded DB body before either Storage or DB is written.
    if (!IMAGE_TYPES.includes(file.type) || file.size <= 0 || file.size > FILE_MAX_BYTES) {
      toast.error("画像ファイルを選択してください（1バイト以上、5GB以下）");
      return;
    }
    if (Array.from(file.name).length > MAX_FILE_NAME_LENGTH) {
      toast.error("ファイル名は255文字以内にしてください");
      return;
    }
    if (!encoded) {
      toast.error(
        `アルバム名は${MAX_ALBUM_NAME_LENGTH}文字以内、本文は${MAX_ALBUM_CAPTION_LENGTH}文字以内で入力してください`,
      );
      return;
    }
    setUploading(true);
    setUploadProgress(0);
    const path = `g/${groupId}/${crypto.randomUUID()}`;
    let inserted = false;
    const controller = new AbortController();
    try {
      const photo = await shrinkPhoto(file);
      if (photo.size > FILE_MAX_BYTES) throw new Error("1つのファイルは5GBまでです");
      await uploadChatFile(photo, path, setUploadProgress, controller.signal);
      await insertBoardEvent(groupId, userId, encoded, {
        image_path: path,
        file_name: photo.name,
        file_type: photo.type,
        file_size: photo.size,
      });
      inserted = true;
      await queryClient.invalidateQueries({ queryKey: ["group-board", groupId] });
      setAlbumName("");
      setCaption("");
      form.reset();
      toast.success("アルバムに画像を追加しました");
    } catch (error) {
      // Remove partial uploads too; never remove a file referenced by a committed message.
      if (!inserted) await supabase.storage.from("chat-images").remove([path]);
      toast.error(error instanceof Error ? error.message : "画像をアップロードできませんでした");
    } finally {
      setUploading(false);
      setUploadProgress(0);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="グループのアルバムとノート"
          title="アルバム・ノート"
        >
          <NotebookPen className="h-4 w-4" />
        </Button>
      </DialogTrigger>
      <DialogContent className="flex max-h-[90dvh] flex-col sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>アルバム・ノート</DialogTitle>
          <DialogDescription>「{groupName}」のメンバー向け共有スペースです。</DialogDescription>
        </DialogHeader>
        <Tabs value={tab} onValueChange={setTab} className="flex min-h-0 flex-1 flex-col">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="albums">アルバム</TabsTrigger>
            <TabsTrigger value="notes">ノート</TabsTrigger>
          </TabsList>
          <TabsContent value="albums" className="min-h-0 flex-1 overflow-y-auto pr-1">
            <form
              className="mb-4 grid gap-3 rounded-xl border p-3"
              onSubmit={(event) => void submitPhoto(event)}
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="grid gap-1 text-sm">
                  アルバム名
                  <Input
                    value={albumName}
                    maxLength={MAX_ALBUM_NAME_LENGTH}
                    onChange={(event) => setAlbumName(event.target.value)}
                    required
                  />
                </label>
                <label className="grid gap-1 text-sm">
                  画像（5GBまで）
                  <Input
                    name="album-photo"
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
                  maxLength={MAX_ALBUM_CAPTION_LENGTH}
                  onChange={(event) => setCaption(event.target.value)}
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
                  {uploading ? `アップロード中 ${uploadProgress}%` : "画像を追加"}
                </Button>
                <span className="text-xs text-muted-foreground">元画像を5GB以下で保存します</span>
              </div>
            </form>
            {board.isPending && (
              <p role="status" className="py-5 text-center text-sm text-muted-foreground">
                読み込み中…
              </p>
            )}
            {board.isError && (
              <p role="alert" className="py-5 text-center text-sm text-destructive">
                アルバムを読み込めませんでした
              </p>
            )}
            {!board.isPending && !board.isError && content.albums.length === 0 && (
              <p className="py-6 text-center text-sm text-muted-foreground">まだ写真はありません</p>
            )}
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {content.albums.map((album) => (
                <BoardPhoto key={album.id} groupId={groupId} album={album} />
              ))}
            </ul>
          </TabsContent>
          <TabsContent value="notes" className="min-h-0 flex-1 overflow-y-auto pr-1">
            <form
              className="mb-4 grid gap-3 rounded-xl border p-3"
              onSubmit={(event) => void submitNote(event)}
            >
              <label className="grid gap-1 text-sm">
                {editingNote ? "ノートを編集" : "新しいノート"}
                <Input
                  value={noteTitle}
                  maxLength={MAX_NOTE_TITLE_LENGTH}
                  onChange={(event) => setNoteTitle(event.target.value)}
                  placeholder="タイトル"
                  required
                />
              </label>
              <Textarea
                value={noteBody}
                maxLength={MAX_NOTE_BODY_LENGTH}
                onChange={(event) => setNoteBody(event.target.value)}
                placeholder="共有したいメモ"
                rows={3}
              />
              <div className="flex gap-2">
                <Button type="submit" disabled={saveNote.isPending}>
                  {editingNote ? (
                    <Pencil className="mr-2 h-4 w-4" />
                  ) : (
                    <Plus className="mr-2 h-4 w-4" />
                  )}
                  {saveNote.isPending ? "保存中…" : editingNote ? "変更を保存" : "ノートを追加"}
                </Button>
                {editingNote && (
                  <Button type="button" variant="outline" onClick={resetNoteForm}>
                    キャンセル
                  </Button>
                )}
              </div>
            </form>
            {board.isPending && (
              <p role="status" className="py-5 text-center text-sm text-muted-foreground">
                読み込み中…
              </p>
            )}
            {board.isError && (
              <p role="alert" className="py-5 text-center text-sm text-destructive">
                ノートを読み込めませんでした
              </p>
            )}
            {!board.isPending && !board.isError && content.notes.length === 0 && (
              <p className="py-6 text-center text-sm text-muted-foreground">
                ノートはまだありません
              </p>
            )}
            <ul className="space-y-3">
              {content.notes.map((note) => (
                <li key={note.noteId} className="rounded-xl border p-3">
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <h3 className="break-words font-semibold">{note.title}</h3>
                      {note.body && (
                        <p className="mt-1 whitespace-pre-wrap break-words text-sm">{note.body}</p>
                      )}
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`「${note.title}」を編集`}
                      onClick={() => {
                        setEditingNote(note);
                        setNoteTitle(note.title);
                        setNoteBody(note.body);
                      }}
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`「${note.title}」を削除`}
                      disabled={removeNote.isPending}
                      onClick={() => void deleteNote(note.noteId)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
