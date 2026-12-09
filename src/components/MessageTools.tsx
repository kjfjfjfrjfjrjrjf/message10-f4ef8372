import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  Bold,
  Italic,
  Strikethrough,
  Code,
  Pencil,
  MessagesSquare,
  Send,
  Copy,
  Mic,
  Lock,
  LockOpen,
  Smile,
  History,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { getProfiles } from "@/lib/data";
import { notifyEvent } from "@/lib/notify.functions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { MESSAGE_WINDOW } from "@/lib/chat-media";
import { markReadAndTouchLastSeen, startReadPulse } from "@/lib/read-receipts";
import { createQueryRefresh } from "@/lib/query-refresh";
import { readTime } from "@/lib/chat-date";
import { isRetiredStickerMessage } from "@/lib/chat-events";
import { ChatLink } from "@/components/ChatLink";

type Kind = "friend" | "group";
type Message = {
  id: string;
  sender_id: string;
  body: string;
  created_at: string;
  edited_at?: string | null | undefined;
  deleted_at?: string | null | undefined;
};

export type HistoryCursor = { created_at: string; id: string };

/** PostgREST predicate for rows strictly older than a (created_at, id) descending cursor. */
// eslint-disable-next-line react-refresh/only-export-components
export function historyCursorFilter(cursor: HistoryCursor): string {
  return `created_at.lt.${cursor.created_at},and(created_at.eq.${cursor.created_at},id.lt.${cursor.id})`;
}

// eslint-disable-next-line react-refresh/only-export-components
export function friendHistoryFilter(
  userId: string,
  friendId: string,
  cursor?: HistoryCursor | null,
): string {
  const conversation = `and(sender_id.eq.${userId},receiver_id.eq.${friendId}),and(sender_id.eq.${friendId},receiver_id.eq.${userId})`;
  return cursor ? `and(or(${conversation}),or(${historyCursorFilter(cursor)}))` : conversation;
}

/** Merge a fetched page with realtime state, preferring already-observed versions of duplicate IDs. */
// eslint-disable-next-line react-refresh/only-export-components
export function reconcileHistoryPage<T extends { id: string; created_at: string }>(
  current: T[],
  fetched: T[],
  includeCurrentRows: boolean,
): T[] {
  const rows = new Map(fetched.map((row) => [row.id, row]));
  for (const row of current) {
    if (includeCurrentRows || rows.has(row.id)) {
      rows.set(row.id, { ...rows.get(row.id), ...row });
    }
  }
  return [...rows.values()]
    .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))
    .slice(-MESSAGE_WINDOW);
}

type EditHistoryEntry = { body: string; editedAt: string };
const EDIT_HISTORY_PREFIX = "soratalk-edit-history:";

function readEditHistory(id: string): EditHistoryEntry[] {
  try {
    const raw = localStorage.getItem(EDIT_HISTORY_PREFIX + id);
    return raw ? (JSON.parse(raw) as EditHistoryEntry[]) : [];
  } catch {
    return [];
  }
}

function rememberEdit(id: string, body: string, editedAt: string) {
  const entries = readEditHistory(id);
  localStorage.setItem(
    EDIT_HISTORY_PREFIX + id,
    JSON.stringify([{ body, editedAt }, ...entries].slice(0, 20)),
  );
}
export function FormattedText({ body }: { body: string }) {
  const displayBody = isRetiredStickerMessage(body) ? "スタンプ機能は終了しました" : body;
  return (
    <div className="min-w-0 break-words [&_p]:whitespace-pre-wrap [&_pre]:overflow-x-auto [&_code]:rounded [&_code]:bg-foreground/10 [&_code]:px-1 [&_a]:underline [&_ul]:list-disc [&_ul]:pl-4 [&_ol]:list-decimal [&_ol]:pl-4">
      <Markdown
        remarkPlugins={[remarkGfm]}
        skipHtml
        disallowedElements={["img", "input"]}
        components={{
          a: ({ children, href }) => <ChatLink href={href}>{children}</ChatLink>,
        }}
      >
        {displayBody}
      </Markdown>
    </div>
  );
}

const QUICK_EMOJI = ["😀", "😂", "🥹", "😍", "👍", "🙏", "🎉", "❤️", "😢", "😮", "🔥", "✨"];
export function TextEditor({
  value,
  onChange,
  disabled = false,
  onSubmit,
  onFiles,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  onSubmit?: () => void;
  onFiles?: (files: File[]) => void;
}) {
  const [emoji, setEmoji] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);
  const wrap = (marker: string) => {
    const start = ref.current?.selectionStart ?? value.length;
    const end = ref.current?.selectionEnd ?? value.length;
    const next =
      value.slice(0, start) + marker + value.slice(start, end) + marker + value.slice(end);
    if (next.length > 1000) return;
    onChange(next);
    requestAnimationFrame(() => {
      ref.current?.focus();
      ref.current?.setSelectionRange(start + marker.length, end + marker.length);
    });
  };
  return (
    <div className="min-w-0 flex-1">
      <div className="flex gap-1">
        {[
          [Bold, "太字", "**"],
          [Italic, "斜体", "*"],
          [Strikethrough, "取り消し線", "~~"],
          [Code, "コード", "`"],
        ].map(([Icon, label, marker]) => {
          if (
            typeof Icon === "string" ||
            typeof label !== "string" ||
            typeof marker !== "string" ||
            !Icon
          )
            return null;
          return (
            <Button
              key={label}
              type="button"
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              aria-label={label}
              title={label}
              disabled={disabled}
              onClick={() => wrap(marker)}
            >
              <Icon className="h-3.5 w-3.5" />
            </Button>
          );
        })}
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-7 w-7"
          aria-label="絵文字"
          title="絵文字"
          aria-expanded={emoji}
          disabled={disabled}
          onClick={() => setEmoji((v) => !v)}
        >
          <Smile className="h-3.5 w-3.5" />
        </Button>
      </div>
      {emoji && (
        <div className="mb-1 flex flex-wrap gap-1">
          {QUICK_EMOJI.map((e) => (
            <button
              key={e}
              type="button"
              className="rounded-md px-1 text-lg hover:bg-muted"
              aria-label={`${e}を入力`}
              onClick={() => {
                const at = ref.current?.selectionStart ?? value.length;
                const next = value.slice(0, at) + e + value.slice(at);
                if (next.length <= 1000) {
                  onChange(next);
                  requestAnimationFrame(() => {
                    ref.current?.focus();
                    ref.current?.setSelectionRange(at + e.length, at + e.length);
                  });
                }
              }}
            >
              {e}
            </button>
          ))}
        </div>
      )}
      <textarea
        ref={ref}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        onKeyDown={(e) => {
          if (
            onSubmit &&
            e.key === "Enter" &&
            (e.ctrlKey || e.metaKey) &&
            !e.nativeEvent.isComposing
          ) {
            e.preventDefault();
            onSubmit();
          }
        }}
        onPaste={(e) => {
          const fs = [...e.clipboardData.files];
          if (onFiles && fs.length) {
            e.preventDefault();
            onFiles(fs);
          }
        }}
        maxLength={1000}
        rows={2}
        aria-label="メッセージ"
        placeholder={onSubmit ? "メッセージを入力（Ctrl+Enterで送信）" : "メッセージを入力"}
        className="w-full resize-none rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground"
      />
    </div>
  );
}

export function EditMessage({
  kind,
  message,
  onEdited,
}: {
  kind: Kind;
  message: Message;
  onEdited: (body: string, at: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [body, setBody] = useState(message.body);
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    const { error } = await supabase.rpc("edit_chat_message", {
      _kind: kind,
      _id: message.id,
      _body: body,
    });
    setBusy(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    rememberEdit(message.id, message.body, new Date().toISOString());
    onEdited(body.trim(), new Date().toISOString());
    setOpen(false);
  }
  return (
    <span className="inline-flex items-center">
      <Dialog
        open={open}
        onOpenChange={(value) => {
          setOpen(value);
          if (value) setBody(message.body);
        }}
      >
        <DialogTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7 shrink-0"
            aria-label="メッセージを編集"
            title="メッセージを編集"
          >
            <Pencil className="h-3.5 w-3.5" />
          </Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>メッセージを編集</DialogTitle>
            <DialogDescription>送信時刻と既読時刻は変わりません。</DialogDescription>
          </DialogHeader>
          <TextEditor value={body} onChange={setBody} disabled={busy} />
          <Button onClick={save} disabled={busy || !body.trim() || body.trim() === message.body}>
            保存
          </Button>
        </DialogContent>
      </Dialog>
      <EditHistoryButton messageId={message.id} />
    </span>
  );
}

function EditHistoryButton({ messageId }: { messageId: string }) {
  const [open, setOpen] = useState(false);
  const entries = open ? readEditHistory(messageId) : [];
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7 shrink-0"
          aria-label="編集履歴"
          title="編集履歴"
        >
          <History className="h-3.5 w-3.5" />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>編集履歴</DialogTitle>
          <DialogDescription>この端末に保存された過去の本文です。</DialogDescription>
        </DialogHeader>
        <div className="max-h-72 space-y-3 overflow-y-auto">
          {entries.length === 0 && (
            <p className="text-sm text-muted-foreground">履歴はありません。</p>
          )}
          {entries.map((entry, index) => (
            <div key={`${entry.editedAt}-${index}`} className="rounded-lg bg-muted p-3">
              <time className="text-xs text-muted-foreground">{readTime(entry.editedAt)}</time>
              <FormattedText body={entry.body} />
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function MessageThread({
  kind,
  message,
  myId,
  targetId,
}: {
  kind: Kind;
  message: Message;
  myId: string;
  targetId: string;
}) {
  const [open, setOpen] = useState(false);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [before, setBefore] = useState<HistoryCursor | null>(null);
  const qc = useQueryClient();
  const readPulse = useRef<ReturnType<typeof startReadPulse> | null>(null);
  const key = ["thread", kind, message.id, before];
  const replies = useQuery({
    queryKey: key,
    enabled: open,
    refetchInterval: open && !before ? 3000 : false,
    queryFn: async () => {
      const table = kind === "friend" ? "messages" : "group_messages";
      let query = supabase
        .from(table)
        .select("id, sender_id, body, created_at, edited_at, deleted_at")
        .eq("reply_to_id", message.id)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(MESSAGE_WINDOW);
      if (before) query = query.or(historyCursorFilter(before));
      const { data, error } = await query;
      if (error) throw error;
      const rows = (data ?? []).reverse();
      const people = await getProfiles([...new Set(rows.map((row) => row.sender_id))]);
      return { rows, people: new Map(people.map((person) => [person.id, person.display_name])) };
    },
  });
  useEffect(() => {
    if (!open) return;
    const refresh = createQueryRefresh(qc);
    const pulse = startReadPulse({
      channelName: `read-thread-${kind}-${targetId}`,
      event: "read-pulse",
      markRead: async () => {
        await markReadAndTouchLastSeen(kind, targetId);
        refresh.invalidate(["friends", "last-sign-in"]);
        if (kind === "group") refresh.invalidate(["groups"]);
        refresh.invalidate([kind === "friend" ? "unread" : "group-unread"]);
        if (kind === "group") refresh.invalidate(["group-reads", targetId]);
      },
    });
    readPulse.current = pulse;
    return () => {
      readPulse.current = null;
      pulse.stop();
      refresh.dispose();
    };
  }, [open, kind, targetId, message.id, qc]);
  useEffect(() => {
    if (!open || !replies.data) return;
    readPulse.current?.notifyDataChange(
      replies.data.rows.filter((row) => row.sender_id !== myId).map((row) => row.id),
    );
  }, [open, replies.data, myId]);
  async function send() {
    if (!body.trim() || busy) return;
    setBusy(true);
    const row = { body: body.trim(), sender_id: myId, reply_to_id: message.id };
    const result =
      kind === "friend"
        ? await supabase
            .from("messages")
            .insert({ ...row, receiver_id: targetId })
            .select("id")
            .single()
        : await supabase
            .from("group_messages")
            .insert({ ...row, group_id: targetId })
            .select("id")
            .single();
    setBusy(false);
    if (result.error) {
      toast.error(result.error.message);
      return;
    }
    setBody("");
    setBefore(null);
    void qc.invalidateQueries({ queryKey: ["thread", kind, message.id] });
    void notifyEvent({
      data: { kind: kind === "friend" ? "message" : "group_message", id: result.data.id },
    }).catch(() => {});
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        setOpen(value);
        if (value) setBefore(null);
      }}
    >
      <DialogTrigger asChild>
        <Button
          size="sm"
          variant="ghost"
          className="h-7 px-2 text-xs"
          aria-label="スレッド返信"
          title="スレッド返信"
        >
          <MessagesSquare className="h-3.5 w-3.5" />
          返信
        </Button>
      </DialogTrigger>
      <DialogContent className="flex max-h-[85dvh] flex-col">
        <DialogHeader>
          <DialogTitle>スレッド返信</DialogTitle>
          <DialogDescription>{readTime(message.created_at)}</DialogDescription>
        </DialogHeader>
        <div className="shrink-0 border-l-2 border-primary pl-3">
          <FormattedText
            body={
              message.deleted_at ? "メッセージは削除されました" : message.body || "添付ファイル"
            }
          />
        </div>
        <div className="min-h-20 space-y-4 overflow-y-auto">
          {replies.isPending && <p role="status">読み込み中…</p>}
          {replies.isError && <p role="alert">返信を取得できませんでした</p>}
          {replies.data?.rows.length === MESSAGE_WINDOW && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                const first = replies.data?.rows[0];
                setBefore(first ? { created_at: first.created_at, id: first.id } : null);
              }}
            >
              以前の返信
            </Button>
          )}
          {before && (
            <Button variant="ghost" size="sm" onClick={() => setBefore(null)}>
              最新の返信
            </Button>
          )}
          {replies.data?.rows.map((reply) => (
            <div key={reply.id} className="border-b pb-3">
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span className="font-bold">
                  {reply.sender_id === myId
                    ? "あなた"
                    : (replies.data.people.get(reply.sender_id) ?? "メンバー")}
                </span>
                <time>{readTime(reply.created_at)}</time>
                {reply.edited_at && <span>編集済み</span>}
                {reply.sender_id === myId && !reply.deleted_at && (
                  <EditMessage
                    kind={kind}
                    message={reply}
                    onEdited={() => {
                      void qc.invalidateQueries({ queryKey: ["thread", kind, message.id] });
                    }}
                  />
                )}
              </div>
              <FormattedText body={reply.deleted_at ? "メッセージは削除されました" : reply.body} />
            </div>
          ))}
          {replies.data?.rows.length === 0 && (
            <p className="text-sm text-muted-foreground">返信はありません</p>
          )}
        </div>
        <form
          className="flex shrink-0 items-end gap-2 border-t pt-2"
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <TextEditor value={body} onChange={setBody} disabled={busy || !!message.deleted_at} />
          <Button
            type="submit"
            size="icon"
            aria-label="返信を送信"
            disabled={busy || !body.trim() || !!message.deleted_at}
          >
            <Send className="h-4 w-4" />
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
export function ReplyQuote({
  parent,
}: {
  parent:
    | {
        id: string;
        body: string;
        deleted_at?: string | null | undefined;
        file_name?: string | null | undefined;
      }
    | undefined;
}) {
  const label = !parent
    ? "前のメッセージへの返信"
    : parent.deleted_at
      ? "削除されたメッセージ"
      : isRetiredStickerMessage(parent.body)
        ? "スタンプ機能は終了しました"
        : parent.body || (parent.file_name ?? "添付ファイル");
  const jump = () => {
    if (!parent) {
      toast("元のメッセージは画面の外にあります。「以前のメッセージ」から探せます");
      return;
    }
    const el = document.getElementById(`msg-${parent.id}`);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.classList.add("bg-primary/15");
    setTimeout(() => el.classList.remove("bg-primary/15"), 1500);
  };
  return (
    <button
      type="button"
      onClick={jump}
      className="mb-1 flex w-full min-w-0 items-center gap-1.5 rounded-xl border-l-4 border-primary bg-foreground/5 px-2 py-1 text-left text-xs"
    >
      <span className="shrink-0 font-bold">返信先:</span>
      <span className="min-w-0 truncate opacity-80">
        {label.length > 40 ? `${label.slice(0, 40)}…` : label}
      </span>
    </button>
  );
}

/** Copies a message's text to the clipboard. */
export function CopyMessage({ body }: { body: string }) {
  if (!body) return null;
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className="h-7 w-7 shrink-0"
      aria-label="メッセージをコピー"
      title="コピー"
      onClick={() => {
        navigator.clipboard?.writeText(body).then(
          () => toast.success("コピーしました"),
          () => toast.error("コピーできませんでした"),
        );
      }}
    >
      <Copy className="h-3.5 w-3.5" />
    </Button>
  );
}

/** Voice message recorder with a lock, review, discard and explicit send step. */
export function VoiceRecorder({
  onDone,
  disabled,
}: {
  onDone: (file: File) => void;
  disabled?: boolean;
}) {
  const [rec, setRec] = useState<MediaRecorder | null>(null);
  const [secs, setSecs] = useState(0);
  const [locked, setLocked] = useState(false);
  const [preview, setPreview] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const discardRef = useRef(false);
  useEffect(() => {
    if (!rec) return;
    const t = setInterval(() => setSecs((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [rec]);
  useEffect(() => {
    if (!preview) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(preview);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [preview]);
  useEffect(
    () => () => {
      if (rec?.state === "recording") {
        discardRef.current = true;
        rec.stop();
      }
    },
    [rec],
  );
  async function start() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const r = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      discardRef.current = false;
      r.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      r.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const type = r.mimeType || "audio/webm";
        const ext = type.includes("mp4") ? "m4a" : type.includes("ogg") ? "ogg" : "webm";
        if (!discardRef.current && chunks.length) {
          setPreview(new File(chunks, `ボイスメッセージ.${ext}`, { type }));
        }
      };
      r.start();
      setSecs(0);
      setLocked(false);
      setPreview(null);
      setRec(r);
    } catch {
      toast.error("マイクの使用を許可してください");
    }
  }
  function stop(discard = false) {
    if (!rec) return;
    discardRef.current = discard;
    if (rec.state === "recording") rec.stop();
    setRec(null);
    setLocked(false);
  }
  function sendPreview() {
    if (!preview) return;
    onDone(preview);
    setPreview(null);
  }
  if (rec)
    return (
      <div className="flex shrink-0 flex-wrap items-center gap-1 rounded-2xl bg-destructive/10 px-2 py-1 text-xs text-destructive">
        <span className="h-2 w-2 animate-pulse rounded-full bg-destructive" aria-hidden="true" />
        <span role="timer" aria-label="録音時間">
          {Math.floor(secs / 60)}:{String(secs % 60).padStart(2, "0")}
        </span>
        {locked ? (
          <>
            <span role="status" className="px-1">
              録音をロック中
            </span>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 px-2"
              aria-label="録音ロックを解除"
              onClick={() => setLocked(false)}
            >
              <LockOpen className="mr-1 h-3.5 w-3.5" />
              解除
            </Button>
          </>
        ) : (
          <>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 px-2"
              aria-label="録音をロック"
              aria-pressed={false}
              onClick={() => setLocked(true)}
            >
              <Lock className="mr-1 h-3.5 w-3.5" />
              ロック
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 px-2"
              aria-label="録音を破棄"
              onClick={() => stop(true)}
            >
              取消
            </Button>
            <Button
              type="button"
              size="sm"
              className="h-7 rounded-full px-2"
              aria-label="録音を停止してプレビュー"
              onClick={() => stop()}
            >
              停止
            </Button>
          </>
        )}
      </div>
    );
  if (preview && previewUrl)
    return (
      <div className="flex min-w-0 shrink-0 flex-col gap-1 rounded-2xl border bg-background p-2">
        <span className="text-xs font-medium">送信前プレビュー</span>
        <audio src={previewUrl} controls preload="metadata" aria-label="録音した音声をプレビュー" />
        <div className="flex justify-end gap-1">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            aria-label="録音を破棄"
            onClick={() => setPreview(null)}
          >
            破棄
          </Button>
          <Button type="button" size="sm" aria-label="ボイスメッセージを送信" onClick={sendPreview}>
            送信
          </Button>
        </div>
      </div>
    );
  return (
    <Button
      type="button"
      size="icon"
      variant="ghost"
      className="shrink-0 rounded-full"
      aria-label="ボイスメッセージを録音"
      title="ボイスメッセージ"
      disabled={disabled}
      onClick={() => void start()}
    >
      <Mic className="h-4 w-4" />
    </Button>
  );
}
