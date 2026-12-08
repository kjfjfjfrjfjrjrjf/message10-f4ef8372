import { useRef, useState } from "react";
import { History, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LocationCard } from "@/components/LocationShare";
import { displayMentionText } from "@/lib/group-mentions";
import { decodeSharedLocation, isRetiredStickerMessage } from "@/lib/chat-events";
import { decodeAlbumMetadata } from "@/lib/group-board";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  searchFriendHistory,
  searchGroupHistory,
  type HistorySearchFilters,
  type HistorySearchMessage,
} from "@/lib/chat-history-search";

// eslint-disable-next-line react-refresh/only-export-components
export function historySearchPageRequest(
  reset: boolean,
  offset: number,
  submittedFilters: HistorySearchFilters | null,
  draftFilters: HistorySearchFilters,
): { filters: HistorySearchFilters; offset: number } | null {
  const filters = reset ? { ...draftFilters } : submittedFilters;
  return filters ? { filters, offset: reset ? 0 : offset } : null;
}

export function ChatHistorySearch({
  kind,
  conversationId,
  myId,
  participants,
}: {
  kind: "friend" | "group";
  conversationId: string;
  myId: string;
  participants: { id: string; name: string }[];
}) {
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState("");
  const [senderId, setSenderId] = useState("");
  const [fromDay, setFromDay] = useState("");
  const [toDay, setToDay] = useState("");
  const [attachmentKind, setAttachmentKind] = useState<"" | "image" | "video" | "audio" | "file">(
    "",
  );
  const [results, setResults] = useState<HistorySearchMessage[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [busy, setBusy] = useState(false);
  const [searched, setSearched] = useState(false);
  const submittedFilters = useRef<HistorySearchFilters | null>(null);
  const filters = (): HistorySearchFilters => ({
    term,
    ...(senderId ? { senderId } : {}),
    ...(fromDay ? { fromDay } : {}),
    ...(toDay ? { toDay } : {}),
    ...(attachmentKind ? { attachmentKind } : {}),
  });
  async function run(reset = true) {
    if (busy) return;
    if (reset) {
      if (!term.trim() && !senderId && !fromDay && !toDay && !attachmentKind) {
        toast.error("キーワード・送信者・日付・添付種別のいずれかを指定してください");
        return;
      }
      if (fromDay && toDay && fromDay > toDay) {
        toast.error("開始日は終了日より前の日付にしてください");
        return;
      }
    }
    const request = historySearchPageRequest(reset, offset, submittedFilters.current, filters());
    if (!request) return;
    setBusy(true);
    try {
      const page =
        kind === "friend"
          ? await searchFriendHistory(myId, conversationId, request.filters, request.offset)
          : await searchGroupHistory(conversationId, request.filters, request.offset);
      if (reset) submittedFilters.current = request.filters;
      setResults((old) => (reset ? page.messages : [...old, ...page.messages]));
      setTotal(page.total);
      setOffset(request.offset + page.messages.length);
      setSearched(true);
    } catch {
      toast.error("過去のメッセージを検索できませんでした");
    } finally {
      setBusy(false);
    }
  }
  const names = new Map(participants.map((person) => [person.id, person.name]));
  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        setOpen(value);
        if (value) {
          setResults([]);
          setSearched(false);
          setOffset(0);
          submittedFilters.current = null;
        }
      }}
    >
      <DialogTrigger asChild>
        <Button
          size="icon"
          variant="ghost"
          aria-label="過去のメッセージを検索"
          title="過去のメッセージを検索"
        >
          <History className="h-4 w-4" />
        </Button>
      </DialogTrigger>
      <DialogContent className="flex max-h-[85dvh] flex-col">
        <DialogHeader>
          <DialogTitle>トーク内を検索</DialogTitle>
          <DialogDescription>
            読み込み済みの範囲だけでなく、過去のメッセージも検索します。
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-2 sm:grid-cols-2"
          onSubmit={(event) => {
            event.preventDefault();
            void run(true);
          }}
        >
          <Input
            autoFocus
            maxLength={100}
            value={term}
            onChange={(event) => setTerm(event.target.value)}
            placeholder="キーワード"
            aria-label="検索キーワード"
          />
          <select
            className="h-10 rounded-xl border bg-background px-3 text-sm"
            value={senderId}
            onChange={(event) => setSenderId(event.target.value)}
            aria-label="送信者で絞り込む"
          >
            <option value="">すべての送信者</option>
            {participants.map((person) => (
              <option key={person.id} value={person.id}>
                {person.id === myId ? "自分" : person.name}
              </option>
            ))}
          </select>
          <select
            className="h-10 rounded-xl border bg-background px-3 text-sm"
            value={attachmentKind}
            onChange={(event) => setAttachmentKind(event.target.value as typeof attachmentKind)}
            aria-label="添付ファイルの種類で絞り込む"
          >
            <option value="">すべての種類</option>
            <option value="image">写真</option>
            <option value="video">動画</option>
            <option value="audio">音声</option>
            <option value="file">その他のファイル</option>
          </select>
          <label className="grid gap-1 text-xs text-muted-foreground">
            開始日
            <Input
              type="date"
              value={fromDay}
              onChange={(event) => setFromDay(event.target.value)}
              aria-label="開始日"
            />
          </label>
          <label className="grid gap-1 text-xs text-muted-foreground">
            終了日
            <Input
              type="date"
              value={toDay}
              onChange={(event) => setToDay(event.target.value)}
              aria-label="終了日"
            />
          </label>
          <Button className="sm:col-span-2" type="submit" disabled={busy}>
            <Search className="mr-2 h-4 w-4" />
            {busy ? "検索中…" : "検索"}
          </Button>
        </form>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {searched && (
            <p className="mb-2 text-xs text-muted-foreground">
              {total}件中 {results.length}件を表示
            </p>
          )}
          {searched && results.length === 0 && (
            <p className="py-6 text-center text-sm text-muted-foreground">見つかりませんでした</p>
          )}
          <ul className="space-y-2">
            {results.map((message) => {
              const location = decodeSharedLocation(message.body);
              const album = decodeAlbumMetadata(message.body);
              return (
                <li key={message.id} className="rounded-xl border p-3">
                  <div className="mb-1 flex items-center justify-between gap-3 text-xs text-muted-foreground">
                    <span className="font-semibold">
                      {names.get(message.sender_id) ?? "メンバー"}
                    </span>
                    <time dateTime={message.created_at}>
                      {new Date(message.created_at).toLocaleString("ja-JP", {
                        dateStyle: "medium",
                        timeStyle: "short",
                      })}
                    </time>
                  </div>
                  {message.deleted_at ? (
                    <span className="text-sm italic text-muted-foreground">
                      メッセージは削除されました
                    </span>
                  ) : location ? (
                    <LocationCard location={location} />
                  ) : album ? (
                    <p className="whitespace-pre-wrap break-words text-sm">
                      アルバム：{album.albumName}
                      {album.caption ? ` — ${album.caption}` : ""}
                    </p>
                  ) : isRetiredStickerMessage(message.body) ? (
                    <p className="text-sm italic text-muted-foreground">
                      スタンプ機能は終了しました
                    </p>
                  ) : (
                    <p className="whitespace-pre-wrap break-words text-sm">
                      {displayMentionText(
                        message.body ||
                          (message.file_name ? `添付: ${message.file_name}` : "添付ファイル"),
                      )}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
          {searched && results.length < total && (
            <Button
              className="mt-3 w-full"
              variant="outline"
              disabled={busy}
              onClick={() => void run(false)}
            >
              {busy ? "読み込み中…" : "さらに読み込む"}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
