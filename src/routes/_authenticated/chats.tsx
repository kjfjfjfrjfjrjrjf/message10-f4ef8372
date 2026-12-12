import { VoiceAudioPlayer } from "@/components/VoiceAudioPlayer";
import {
  CopyMessage,
  VoiceRecorder,
  ReplyQuote,
  FormattedText,
  TextEditor,
  EditMessage,
  MessageThread,
  friendHistoryFilter,
  reconcileHistoryPage,
  type HistoryCursor,
} from "@/components/MessageTools";
import {
  getChatPhotoOptions,
  mediaError,
  videoDuration,
  shrinkPhoto,
  uploadChatFile,
  mimeTypeForFile,
  messageWindow,
  MESSAGE_WINDOW,
} from "@/lib/chat-media";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { z } from "zod";
import { toast } from "sonner";
import {
  Phone,
  Mic,
  Send,
  Video,
  UsersRound,
  Paperclip,
  Clock,
  Trash2,
  Bell,
  BellOff,
  FileText,
  Download,
  X,
  Search,
  Pin,
  Pencil,
  Mail,
  Paintbrush,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  getMe,
  getFriends,
  getUnread,
  getMutes,
  setMuted,
  startCall,
  signedUrl,
  CHAT_IMAGE_8K,
  chatState,
  getGroups,
  getGroupUnread,
  type Profile,
} from "@/lib/data";
import { CreateGroupDialog, GroupConversation, JoinGroupDialog } from "@/components/GroupChat";
import { notifyEvent } from "@/lib/notify.functions";
import { createRealtimeReconnectHandler } from "@/lib/realtime-recovery";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { UserAvatar } from "@/components/UserAvatar";
import { ChatDateSeparator } from "@/components/ChatDateSeparator";
import { PinButton, ReactionChips, ReactionPicker } from "@/components/ChatExtras";
import { getPins, pinnedFirst, useReactions } from "@/lib/chat-extras";
import {
  clearDeviceUnread,
  listDeviceUnread,
  markDeviceUnread,
  subscribeToDeviceUnread,
  type DeviceUnreadConversation,
} from "@/lib/device-unread";
import { markReadAndTouchLastSeen, startReadPulse } from "@/lib/read-receipts";
import { loadChatReadPosition, saveChatReadPosition } from "@/lib/chat-read-positions";
import { createQueryRefresh } from "@/lib/query-refresh";
import { AttachmentActions } from "@/components/AttachmentActions";
import { ImageLightbox } from "@/components/ImageLightbox";
import { ChatHistorySearch } from "@/components/ChatHistorySearch";
import { ChatDisplayToggle, ChatToolbarHelp } from "@/components/ChatToolbarHelp";
import { ChatExportButton } from "@/components/ChatExportButton";
import { ChatBackgroundSetting } from "@/components/ChatBackgroundSetting";
import { getChatBackgroundStyle } from "@/lib/chat-backgrounds";
import { useChatBackground } from "@/hooks/use-chat-background";
import { FriendAlbumDialog } from "@/components/FriendAlbumDialog";
import { ChatImageEditor } from "@/components/ChatImageEditor";
import { QuickReplies } from "@/components/QuickReplies";
import { LocationCard, ShareLocationButton } from "@/components/LocationShare";
import { LocationPermissionPrompt } from "@/components/LocationPermissionPrompt";
import {
  setChatConversationActive,
  CHAT_WIDE_VIEW_EVENT,
  getChatWideViewPreference,
  setChatFocusActive,
  setChatWideViewPreference,
  shouldExitChatWideViewOnEscape,
} from "@/lib/chat-layout-preferences";
import { MessageForwarder } from "@/components/MessageForwarder";
import { decodeAlbumMetadata } from "@/lib/group-board";
import {
  decodeSharedLocation,
  isRetiredStickerMessage,
  visibleMessagesForUser,
} from "@/lib/chat-events";
import { matchesConversationFilter } from "@/lib/conversation-filter";
import { useChatDraft } from "@/hooks/use-chat-draft";
import { scrollChatToEndAfterRender } from "@/lib/chat-scroll";
import {
  enqueueTextMessage,
  getQueuedTextMessages,
  removeQueuedTextMessage,
  subscribeToSendQueue,
} from "@/lib/message-send-queue";
import { intlLocaleForUiLanguage, useAppI18n } from "@/lib/app-i18n";

export const Route = createFileRoute("/_authenticated/chats")({
  validateSearch: z.object({
    with: z.string().uuid().optional(),
    group: z.string().uuid().optional(),
  }),
  head: () => ({
    meta: [
      { title: "チャット｜そらトーク" },
      { name: "description", content: "フレンドとメッセージ" },
      { property: "og:title", content: "チャット｜そらトーク" },
      { property: "og:description", content: "フレンドとメッセージ" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ChatsPage,
});

type Msg = {
  edited_at?: string | null;
  reply_to_id?: string | null;
  id: string;
  sender_id: string;
  receiver_id: string;
  body: string;
  created_at: string;
  read_at?: string | null | undefined;
  image_path?: string | null | undefined;
  file_name?: string | null | undefined;
  file_type?: string | null | undefined;
  file_size?: number | null | undefined;
  deleted_at?: string | null | undefined;
};

type CallRequest = { kind: "video" | "audio"; ids: string[]; passcode?: string };

const time = (d: string, locale: string) =>
  new Date(d).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });

function ChatsPage() {
  const { language } = useAppI18n();
  const locale = intlLocaleForUiLanguage(language);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const search = Route.useSearch();
  const me = useQuery({ queryKey: ["me"], queryFn: getMe });
  const friends = useQuery({
    queryKey: ["friends"],
    queryFn: () => getFriends(me.data!.id),
    enabled: !!me.data,
  });
  const unread = useQuery({
    queryKey: ["unread", me.data?.id],
    queryFn: () => getUnread(me.data!.id),
    enabled: !!me.data,
  });
  const groups = useQuery({
    queryKey: ["groups", me.data?.id],
    queryFn: () => getGroups(me.data!.id),
    enabled: !!me.data,
  });
  const groupUnread = useQuery({
    queryKey: ["group-unread", me.data?.id],
    queryFn: async () => {
      const options = { queryKey: ["groups", me.data!.id], queryFn: () => getGroups(me.data!.id) };
      const knownGroups = qc.getQueryState(options.queryKey)?.isInvalidated
        ? await qc.fetchQuery(options)
        : await qc.ensureQueryData(options);
      return getGroupUnread(me.data!.id, knownGroups);
    },
    enabled: !!me.data,
  });
  const [sel, setSel] = useState<Profile | null>(null);
  const [selGroupId, setSelGroupId] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const [deviceUnread, setDeviceUnread] = useState<DeviceUnreadConversation[]>([]);
  const [callRequest, setCallRequest] = useState<CallRequest | null>(null);
  const qn = q.trim().toLowerCase();
  const pins = useQuery({ queryKey: ["pins"], queryFn: getPins });
  const pinnedGroups = useMemo(() => new Set(pins.data?.group ?? []), [pins.data?.group]);
  const pinnedFriends = useMemo(() => new Set(pins.data?.friend ?? []), [pins.data?.friend]);
  const deviceUnreadKeys = useMemo(
    () => new Set(deviceUnread.map((item) => `${item.conversationType}:${item.conversationId}`)),
    [deviceUnread],
  );
  const shownGroups = useMemo(
    () =>
      groups.data &&
      pinnedFirst(
        groups.data.filter((g) =>
          matchesConversationFilter({
            name: g.name,
            query: q,
            unreadOnly,
            unreadCount: groupUnread.data?.[g.id] ?? 0,
            deviceUnread: deviceUnreadKeys.has(`group:${g.id}`),
            pinnedOnly,
            pinned: pinnedGroups.has(g.id),
          }),
        ),
        pinnedGroups,
      ),
    [deviceUnreadKeys, groupUnread.data, groups.data, pinnedGroups, pinnedOnly, q, unreadOnly],
  );
  const shownFriends = useMemo(
    () =>
      friends.data &&
      pinnedFirst(
        friends.data.filter((f) =>
          matchesConversationFilter({
            name: f.display_name,
            query: q,
            unreadOnly,
            unreadCount: unread.data?.[f.id] ?? 0,
            deviceUnread: deviceUnreadKeys.has(`friend:${f.id}`),
            pinnedOnly,
            pinned: pinnedFriends.has(f.id),
          }),
        ),
        pinnedFriends,
      ),
    [deviceUnreadKeys, friends.data, pinnedFriends, pinnedOnly, q, unread.data, unreadOnly],
  );
  const selGroup = groups.data?.find((g) => g.id === selGroupId) ?? null;
  const open = !!sel || !!selGroup;
  const [wideChat, setWideChat] = useState(false);
  const focusOnly = open && wideChat;

  useEffect(() => {
    const sync = () => setWideChat(getChatWideViewPreference());
    sync();
    window.addEventListener(CHAT_WIDE_VIEW_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(CHAT_WIDE_VIEW_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  useEffect(() => {
    setChatFocusActive(focusOnly);
    return () => setChatFocusActive(false);
  }, [focusOnly]);

  useEffect(() => {
    setChatConversationActive(open);
    return () => setChatConversationActive(false);
  }, [open]);

  useEffect(() => {
    if (!focusOnly) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const dialogOpen = !!document.querySelector('[role="dialog"], [role="alertdialog"]');
      if (!shouldExitChatWideViewOnEscape(event, focusOnly, dialogOpen)) return;
      event.preventDefault();
      setChatWideViewPreference(false);
      setWideChat(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [focusOnly]);

  function toggleWideChat() {
    const next = !wideChat;
    setChatWideViewPreference(next);
    setWideChat(next);
  }

  useEffect(() => {
    const userId = me.data?.id;
    if (!userId) {
      setDeviceUnread([]);
      return;
    }
    const refresh = () => setDeviceUnread(listDeviceUnread(userId));
    refresh();
    return subscribeToDeviceUnread(refresh);
  }, [me.data?.id]);

  useEffect(() => {
    if (!search.with || !friends.data) return;
    const f = friends.data.find((x) => x.id === search.with);
    if (f) {
      if (me.data?.id) clearDeviceUnread(me.data.id, "friend", f.id);
      setSel(f);
      setSelGroupId(null);
    }
  }, [search.with, friends.data, me.data?.id]);
  useEffect(() => {
    if (search.group) {
      if (me.data?.id) clearDeviceUnread(me.data.id, "group", search.group);
      setSelGroupId(search.group);
      setSel(null);
    }
  }, [search.group, me.data?.id]);

  function pickFriend(f: Profile) {
    if (me.data?.id) clearDeviceUnread(me.data.id, "friend", f.id);
    setSel(f);
    setSelGroupId(null);
  }
  function pickGroup(id: string) {
    if (me.data?.id) clearDeviceUnread(me.data.id, "group", id);
    setSelGroupId(id);
    setSel(null);
  }
  function closeAll() {
    setSel(null);
    setSelGroupId(null);
    navigate({ to: "/chats", search: {} });
  }

  function call(kind: "video" | "audio", ids: string[], passcode?: string) {
    setCallRequest({ kind, ids, ...(passcode === undefined ? {} : { passcode }) });
  }

  async function startCheckedCall(request: CallRequest) {
    try {
      const id = await startCall(request.kind, request.ids, request.passcode);
      setCallRequest(null);
      navigate({ to: "/call/$id", params: { id } });
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  return (
    <div
      className={`grid h-full min-h-0 gap-3 ${focusOnly ? "grid-cols-1 grid-rows-[auto_minmax(0,1fr)]" : "grid-rows-[auto_minmax(0,1fr)] md:grid-cols-[260px_1fr]"}`}
    >
      <CallPreflightDialog
        request={callRequest}
        onOpenChange={(open) => {
          if (!open) setCallRequest(null);
        }}
        onStart={startCheckedCall}
      />
      <div className="col-span-full">
        <LocationPermissionPrompt />
      </div>
      <aside
        className={`flex min-h-0 flex-col overflow-y-auto rounded-3xl bg-card p-3 shadow-soft ${focusOnly ? "hidden" : open ? "hidden md:flex" : "flex"}`}
      >
        <div className="relative mb-2 px-1">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="名前で検索"
            aria-label="フレンド・グループを名前で検索"
            className="rounded-full pl-9"
          />
        </div>
        <div className="mb-2 flex gap-2">
          <Button
            type="button"
            variant={unreadOnly ? "default" : "outline"}
            size="sm"
            className="flex-1 rounded-full"
            aria-pressed={unreadOnly}
            onClick={() => setUnreadOnly((value) => !value)}
          >
            未読のみ
          </Button>
          <Button
            type="button"
            variant={pinnedOnly ? "default" : "outline"}
            size="sm"
            className="flex-1 rounded-full"
            aria-pressed={pinnedOnly}
            onClick={() => setPinnedOnly((value) => !value)}
          >
            ピン留めのみ
          </Button>
        </div>
        {(unreadOnly || pinnedOnly) &&
          groups.isSuccess &&
          friends.isSuccess &&
          unread.isSuccess &&
          groupUnread.isSuccess &&
          pins.isSuccess &&
          shownGroups?.length === 0 &&
          shownFriends?.length === 0 && (
            <p className="mb-2 px-3 text-sm text-muted-foreground">該当する会話はありません</p>
          )}
        <div className="flex items-center justify-between px-2 py-1">
          <h2 className="font-bold">グループ</h2>
          <CreateGroupDialog
            friends={friends.data ?? []}
            onCreated={(id) => {
              qc.invalidateQueries({ queryKey: ["groups"] });
              pickGroup(id);
            }}
          />
          <JoinGroupDialog />
        </div>
        <ul className="mt-1 space-y-1">
          {groups.data?.length === 0 && (
            <li className="px-3 py-2 text-sm text-muted-foreground">
              「作成」からフレンドとグループを作れます
            </li>
          )}
          {shownGroups?.map((g) => {
            const n = groupUnread.data?.[g.id] ?? 0;
            return (
              <li key={g.id}>
                <button
                  onClick={() => pickGroup(g.id)}
                  className={`flex w-full items-center gap-3 rounded-2xl p-3 text-left transition-colors hover:bg-muted ${selGroupId === g.id ? "bg-secondary" : ""}`}
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-secondary text-primary">
                    <UsersRound className="h-5 w-5" />
                  </span>
                  <span className="mr-auto min-w-0 truncate font-bold">{g.name}</span>
                  {pinnedGroups.has(g.id) && (
                    <Pin className="h-3.5 w-3.5 shrink-0 text-primary" aria-label="ピン留め中" />
                  )}
                  {g.muted && (
                    <BellOff
                      className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
                      aria-label="通知オフ"
                    />
                  )}
                  {selGroupId !== g.id && (n > 0 || deviceUnreadKeys.has(`group:${g.id}`)) && (
                    <span
                      aria-label={n > 0 ? `未読 ${n}件` : "この端末で未読にしました"}
                      className="flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1.5 text-[11px] font-bold text-destructive-foreground"
                    >
                      {n > 0 ? (n > 99 ? "99+" : n) : "未読"}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
        <div className="mt-3 flex items-center justify-between border-t px-2 pb-1 pt-3">
          <h2 className="font-bold">フレンド</h2>
          <GroupDialog friends={friends.data ?? []} onStart={(ids, pw) => call("video", ids, pw)} />
        </div>
        <ul className="mt-2 space-y-1">
          {friends.data?.length === 0 && (
            <li className="p-3 text-sm text-muted-foreground">
              まだフレンドがいません。
              <Link to="/friends" className="font-bold text-primary">
                コードで申請
              </Link>
              しましょう。
            </li>
          )}
          {qn && !unreadOnly && shownFriends?.length === 0 && shownGroups?.length === 0 && (
            <li className="p-3 text-sm text-muted-foreground">見つかりませんでした</li>
          )}
          {shownFriends?.map((f) => (
            <li key={f.id}>
              <button
                onClick={() => pickFriend(f)}
                className={`flex w-full items-center gap-3 rounded-2xl p-3 text-left transition-colors hover:bg-muted ${sel?.id === f.id ? "bg-secondary" : ""}`}
              >
                <UserAvatar userId={f.id} name={f.display_name} path={f.avatar_path} />
                <span className="mr-auto min-w-0 truncate font-bold">{f.display_name}</span>
                {pinnedFriends.has(f.id) && (
                  <Pin className="h-3.5 w-3.5 shrink-0 text-primary" aria-label="ピン留め中" />
                )}
                {sel?.id !== f.id &&
                  ((unread.data?.[f.id] ?? 0) > 0 || deviceUnreadKeys.has(`friend:${f.id}`)) && (
                    <span
                      aria-label={
                        (unread.data?.[f.id] ?? 0) > 0
                          ? `未読 ${unread.data?.[f.id]}件`
                          : "この端末で未読にしました"
                      }
                      className="flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1.5 text-[11px] font-bold text-destructive-foreground"
                    >
                      {(unread.data?.[f.id] ?? 0) > 0
                        ? (unread.data?.[f.id] ?? 0) > 99
                          ? "99+"
                          : unread.data?.[f.id]
                        : "未読"}
                    </span>
                  )}
              </button>
            </li>
          ))}
        </ul>
      </aside>
      <section
        className={`flex min-h-0 flex-col overflow-hidden bg-card shadow-soft ${focusOnly ? "rounded-none" : "rounded-3xl"} ${open ? "flex" : "hidden md:flex"}`}
      >
        {selGroup && me.data ? (
          <GroupConversation
            key={selGroup.id}
            me={me.data}
            group={selGroup}
            friends={friends.data ?? []}
            groups={groups.data ?? []}
            wideChat={wideChat}
            onToggleWideChat={toggleWideChat}
            onBack={closeAll}
            onLeft={closeAll}
          />
        ) : sel && me.data ? (
          <Conversation
            key={sel.id}
            me={me.data}
            friend={sel}
            forwardFriends={friends.data ?? []}
            forwardGroups={groups.data ?? []}
            locale={locale}
            wideChat={wideChat}
            onToggleWideChat={toggleWideChat}
            onBack={closeAll}
            onCall={(k) => call(k, [sel.id])}
          />
        ) : (
          <div className="flex flex-1 items-center justify-center text-muted-foreground">
            フレンドかグループを選んで会話をはじめましょう
          </div>
        )}
      </section>
    </div>
  );
}

function CallPreflightDialog({
  request,
  onOpenChange,
  onStart,
}: {
  request: CallRequest | null;
  onOpenChange: (open: boolean) => void;
  onStart: (request: CallRequest) => Promise<void>;
}) {
  const [status, setStatus] = useState<"idle" | "checking" | "ready" | "denied">("idle");
  const [error, setError] = useState("");
  const [level, setLevel] = useState(0);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [recorderSupported, setRecorderSupported] = useState(false);
  const [recording, setRecording] = useState(false);
  const [sampleUrl, setSampleUrl] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const recorder = useRef<MediaRecorder | null>(null);
  const recordingChunks = useRef<Blob[]>([]);

  useEffect(() => {
    if (!request) {
      setStatus("idle");
      setLevel(0);
      setError("");
      setStream(null);
      return;
    }
    let cancelled = false;
    let frame = 0;
    let context: AudioContext | null = null;
    let acquired: MediaStream | null = null;
    setStatus("checking");
    setError("");
    setLevel(0);
    setSampleUrl(null);
    setRecording(false);
    recorder.current = null;

    void (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error(
            "このブラウザーではマイクを利用できません。対応ブラウザーでお試しください。",
          );
        }
        acquired = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        if (cancelled) {
          acquired.getTracks().forEach((track) => track.stop());
          return;
        }
        setStream(acquired);
        setRecorderSupported(typeof MediaRecorder !== "undefined");
        setStatus("ready");
        if (typeof window.AudioContext === "undefined") return;
        try {
          context = new window.AudioContext();
          const analyser = context.createAnalyser();
          analyser.fftSize = 512;
          context.createMediaStreamSource(acquired).connect(analyser);
          const samples = new Uint8Array(analyser.fftSize);
          const measure = () => {
            if (cancelled) return;
            analyser.getByteTimeDomainData(samples);
            let sum = 0;
            for (const sample of samples) {
              const centered = (sample - 128) / 128;
              sum += centered * centered;
            }
            setLevel(Math.min(100, Math.round(Math.sqrt(sum / samples.length) * 240)));
            frame = window.requestAnimationFrame(measure);
          };
          frame = window.requestAnimationFrame(measure);
          await context.resume();
        } catch {
          // The permission check and optional recording remain usable without an analyser.
        }
      } catch (cause) {
        if (cancelled) return;
        setStatus("denied");
        const name = cause instanceof DOMException ? cause.name : "";
        setError(
          name === "NotAllowedError" || name === "PermissionDeniedError"
            ? "マイクが許可されていません。ブラウザーのサイト設定でマイクを許可してから、もう一度お試しください。"
            : cause instanceof Error
              ? cause.message
              : "マイクを確認できませんでした。接続されているか確認してください。",
        );
      }
    })();

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(frame);
      if (recorder.current?.state === "recording") {
        recorder.current.ondataavailable = null;
        recorder.current.onstop = null;
        recorder.current.stop();
      }
      recorder.current = null;
      acquired?.getTracks().forEach((track) => track.stop());
      if (context && context.state !== "closed") void context.close();
    };
  }, [request, attempt]);

  useEffect(
    () => () => {
      if (sampleUrl) URL.revokeObjectURL(sampleUrl);
    },
    [sampleUrl],
  );

  function beginRecording() {
    if (!stream || !recorderSupported) return;
    try {
      const current = new MediaRecorder(stream);
      recordingChunks.current = [];
      current.ondataavailable = (event) => {
        if (event.data.size) recordingChunks.current.push(event.data);
      };
      current.onstop = () => {
        const blob = new Blob(recordingChunks.current, { type: current.mimeType || "audio/webm" });
        if (blob.size) setSampleUrl(URL.createObjectURL(blob));
        setRecording(false);
      };
      current.start();
      recorder.current = current;
      setSampleUrl(null);
      setRecording(true);
    } catch {
      setRecorderSupported(false);
    }
  }

  return (
    <Dialog open={!!request} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>通話前の音声チェック</DialogTitle>
          <DialogDescription>
            マイクの許可と入力を確認します。チェック音声や録音はこの端末内だけで扱い、送信しません。
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          {status === "checking" && (
            <p role="status" className="text-sm text-muted-foreground">
              マイクの許可を確認しています…
            </p>
          )}
          {status === "denied" && (
            <div
              role="alert"
              className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm"
            >
              {error}
              <Button
                type="button"
                variant="outline"
                className="mt-2 w-full"
                onClick={() => setAttempt((value) => value + 1)}
              >
                マイクを再確認
              </Button>
            </div>
          )}
          {status === "ready" && (
            <>
              <div className="rounded-xl border p-3">
                <div className="mb-2 flex items-center gap-2 text-sm font-medium">
                  <Mic className="h-4 w-4" /> マイク入力レベル
                </div>
                <div
                  role="meter"
                  aria-label="マイク入力レベル"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={level}
                  className="h-3 overflow-hidden rounded-full bg-muted"
                >
                  <div
                    className="h-full rounded-full bg-primary transition-[width] duration-100"
                    style={{ width: `${level}%` }}
                  />
                </div>
                <p className="mt-2 text-xs text-muted-foreground">
                  {typeof window.AudioContext === "undefined"
                    ? "マイクは許可されています。音声レベル表示はこのブラウザーで利用できません。"
                    : level > 2
                      ? "音声を検出しています。"
                      : "話すとレベル表示が動きます。マイクに向かって話してみてください。"}
                </p>
              </div>
              {recorderSupported ? (
                <div className="space-y-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full"
                    onClick={() => {
                      if (recording) recorder.current?.stop();
                      else beginRecording();
                    }}
                  >
                    {recording ? "録音を停止" : "短い録音でテスト"}
                  </Button>
                  {sampleUrl && (
                    <audio
                      controls
                      src={sampleUrl}
                      className="w-full"
                      aria-label="録音した音声のテスト再生"
                    />
                  )}
                </div>
              ) : (
                <p role="status" className="text-xs text-muted-foreground">
                  このブラウザーは録音テスト（MediaRecorder）に対応していません。マイク入力レベルで確認できます。
                </p>
              )}
            </>
          )}
        </div>
        <div className="flex gap-2">
          <Button
            type="button"
            variant="ghost"
            className="flex-1"
            onClick={() => onOpenChange(false)}
          >
            キャンセル
          </Button>
          <Button
            type="button"
            className="flex-1"
            disabled={status !== "ready" || starting || recording || !request}
            onClick={() => {
              if (!request) return;
              setStarting(true);
              void onStart(request).finally(() => setStarting(false));
            }}
          >
            {starting
              ? "発信しています…"
              : request?.kind === "audio"
                ? "音声通話を開始"
                : "ビデオ通話を開始"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function GroupDialog({
  friends,
  onStart,
}: {
  friends: Profile[];
  onStart: (ids: string[], passcode?: string) => void;
}) {
  const [picked, setPicked] = useState<string[]>([]);
  const [pw, setPw] = useState("");
  const pwOk = pw === "" || (pw.length >= 4 && pw.length <= 20);
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button size="sm" variant="secondary">
          <UsersRound className="h-4 w-4" />
          会議
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>ビデオ会議に招待</DialogTitle>
          <DialogDescription>招待するフレンドを選んでください。</DialogDescription>
        </DialogHeader>
        <ul className="max-h-72 space-y-2 overflow-y-auto">
          {friends.map((f) => (
            <li key={f.id}>
              <label className="flex items-center gap-3 rounded-xl p-2 hover:bg-muted">
                <Checkbox
                  checked={picked.includes(f.id)}
                  onCheckedChange={(c) =>
                    setPicked((p) => (c ? [...p, f.id] : p.filter((x) => x !== f.id)))
                  }
                />
                {f.display_name}
              </label>
            </li>
          ))}
        </ul>
        <div className="space-y-1">
          <label className="text-sm font-bold" htmlFor="meeting-pw">
            会議のパスワード（なしでもOK）
          </label>
          <Input
            id="meeting-pw"
            type="text"
            autoComplete="off"
            maxLength={20}
            placeholder="4〜20文字"
            value={pw}
            onChange={(e) => setPw(e.target.value)}
          />
          {!pwOk && <p className="text-xs text-destructive">パスワードは4〜20文字にしてください</p>}
          {pw && pwOk && (
            <p className="text-xs text-muted-foreground">
              招待した人には、このパスワードを別に伝えてください。
            </p>
          )}
        </div>
        <Button disabled={!picked.length || !pwOk} onClick={() => onStart(picked, pw || undefined)}>
          {picked.length}人と会議をはじめる
        </Button>
      </DialogContent>
    </Dialog>
  );
}

function Conversation({
  me,
  friend,
  forwardFriends,
  forwardGroups,
  locale,
  wideChat,
  onToggleWideChat,
  onBack,
  onCall,
}: {
  me: Profile;
  friend: Profile;
  forwardFriends: Profile[];
  forwardGroups: import("@/lib/data").Group[];
  locale: string;
  wideChat: boolean;
  onToggleWideChat: () => void;
  onBack: () => void;
  onCall: (k: "video" | "audio") => void;
}) {
  const qc = useQueryClient();
  const draftKey = `soratalk-draft-${me.id}-${friend.id}`;
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useChatDraft(draftKey);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [uploadStage, setUploadStage] = useState<"preparing" | "uploading">("preparing");
  const [before, setBefore] = useState<HistoryCursor | null>(null);
  const [hasOlder, setHasOlder] = useState(false);
  const abortUpload = useRef<AbortController | null>(null);
  const uploadingRef = useRef(false);
  const sendingFiles = useRef(false);
  const imageEditResolve = useRef<((file: File | null) => void) | null>(null);
  const [imageToEdit, setImageToEdit] = useState<File | null>(null);
  const [editImagesBeforeSend, setEditImagesBeforeSend] = useState(false);
  const readPulse = useRef<ReturnType<typeof startReadPulse> | null>(null);
  useEffect(
    () => () => {
      abortUpload.current?.abort();
      imageEditResolve.current?.(null);
      imageEditResolve.current = null;
    },
    [],
  );
  const [findOpen, setFindOpen] = useState(false);
  const [find, setFind] = useState("");
  const [friendTyping, setFriendTyping] = useState(false);
  const [atBottom, setAtBottom] = useState(true);
  const [backgroundOpen, setBackgroundOpen] = useState(false);
  const chatBackground = useChatBackground(me.id, "friend", friend.id);
  const scrollToLatestAfterLoad = useRef(false);
  const scroller = useRef<HTMLDivElement>(null);
  const positionSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastPositionSaved = useRef<string | null>(null);
  const typingCh = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const lastTypingSent = useRef(0);
  useEffect(
    () => () => {
      if (positionSaveTimer.current) clearTimeout(positionSaveTimer.current);
    },
    [],
  );
  useEffect(() => {
    const room = [me.id, friend.id].sort().join("-");
    let hide: ReturnType<typeof setTimeout> | undefined;
    const ch = supabase
      .channel(`typing-${room}`, { config: { broadcast: { self: false } } })
      .on("broadcast", { event: "typing" }, ({ payload }) => {
        if (payload?.from !== friend.id) return;
        setFriendTyping(true);
        clearTimeout(hide);
        hide = setTimeout(() => setFriendTyping(false), 4000);
      })
      .subscribe();
    typingCh.current = ch;
    return () => {
      clearTimeout(hide);
      setFriendTyping(false);
      typingCh.current = null;
      supabase.removeChannel(ch);
    };
  }, [me.id, friend.id]);
  const onType = (v: string) => {
    setText(v);
    const now = Date.now();
    if (v && now - lastTypingSent.current > 2000 && typingCh.current) {
      lastTypingSent.current = now;
      void typingCh.current.send({ type: "broadcast", event: "typing", payload: { from: me.id } });
    }
  };
  const fq = find.trim().toLowerCase();
  const visibleMessages = visibleMessagesForUser(msgs, me.id);
  const shown = fq
    ? visibleMessages.filter(
        (m) =>
          !m.deleted_at &&
          (m.body.toLowerCase().includes(fq) || (m.file_name ?? "").toLowerCase().includes(fq)),
      )
    : visibleMessages;
  const end = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const [dragging, setDragging] = useState(false);
  const [queuedCount, setQueuedCount] = useState(0);
  const flushingQueue = useRef(false);
  const sendMany = (fs: File[]) => {
    if (sendingFiles.current || uploadingRef.current) return;
    sendingFiles.current = true;
    void (async () => {
      try {
        for (const f of fs) await sendFile(f);
      } finally {
        sendingFiles.current = false;
      }
    })();
  };
  const mutes = useQuery({ queryKey: ["mutes"], queryFn: getMutes });
  const muted = (mutes.data ?? []).includes(friend.id);
  const reactions = useReactions("friend", friend.id, me.id);

  useEffect(() => {
    const update = () => setQueuedCount(getQueuedTextMessages(me.id, friend.id).length);
    update();
    return subscribeToSendQueue(update);
  }, [friend.id, me.id]);

  useEffect(() => {
    chatState.openFriendId = friend.id;
    const refresh = createQueryRefresh(qc);
    const markRead = async () => {
      await markReadAndTouchLastSeen("friend", friend.id);
      refresh.invalidate(["unread"]);
      refresh.invalidate(["friends", "last-sign-in"]);
    };
    const pulse = startReadPulse({
      channelName: `read-friend-${[me.id, friend.id].sort().join("-")}`,
      event: "read-pulse",
      markRead,
    });
    readPulse.current = pulse;
    return () => {
      if (chatState.openFriendId === friend.id) chatState.openFriendId = null;
      readPulse.current = null;
      pulse.stop();
      refresh.dispose();
    };
  }, [me.id, friend.id, qc]);

  useEffect(() => {
    const history = supabase
      .from("messages")
      .select("*")
      .or(friendHistoryFilter(me.id, friend.id, before))
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(MESSAGE_WINDOW);
    let alive = true;
    history.then(({ data, error }) => {
      if (!alive) return;
      if (error) {
        scrollToLatestAfterLoad.current = false;
        toast.error("メッセージを取得できませんでした");
        return;
      }
      setHasOlder(data?.length === MESSAGE_WINDOW);
      setMsgs((prev) => reconcileHistoryPage(prev, (data ?? []).reverse(), !before));
      if (scrollToLatestAfterLoad.current) {
        scrollToLatestAfterLoad.current = false;
        scrollChatToEndAfterRender(end.current, () => setAtBottom(true));
      }
      readPulse.current?.notifyDataChange(
        (data ?? []).filter((m) => m.receiver_id === me.id && !m.read_at).map((m) => m.id),
      );
      if (!before) {
        void loadChatReadPosition("friend", friend.id)
          .then((position) => {
            if (!alive || !position?.lastReadMessageId) return;
            requestAnimationFrame(() => {
              const anchor = document.getElementById(`msg-${position.lastReadMessageId}`);
              if (anchor) {
                lastPositionSaved.current = position.lastReadMessageId;
                anchor.scrollIntoView({ block: "center", behavior: "auto" });
                setAtBottom(false);
                return;
              }
              void (async () => {
                const { data: savedMessage } = await supabase
                  .from("messages")
                  .select("*")
                  .eq("id", position.lastReadMessageId!)
                  .maybeSingle();
                if (!alive || !savedMessage) return;
                const cursor = {
                  created_at: savedMessage.created_at,
                  id: savedMessage.id,
                };
                const { data: preceding, error: precedingError } = await supabase
                  .from("messages")
                  .select("*")
                  .or(friendHistoryFilter(me.id, friend.id, cursor))
                  .order("created_at", { ascending: false })
                  .order("id", { ascending: false })
                  .limit(MESSAGE_WINDOW - 1);
                if (!alive || precedingError) return;
                setMsgs([...(preceding ?? []).reverse(), savedMessage as Msg]);
                setHasOlder((preceding?.length ?? 0) === MESSAGE_WINDOW - 1);
                lastPositionSaved.current = position.lastReadMessageId;
                requestAnimationFrame(() => {
                  document
                    .getElementById(`msg-${position.lastReadMessageId}`)
                    ?.scrollIntoView({ block: "center", behavior: "auto" });
                  setAtBottom(false);
                });
              })().catch(() => {});
            });
          })
          .catch(() => {});
      }
    });
    return () => {
      alive = false;
    };
  }, [me.id, friend.id, before]);

  useEffect(() => {
    let alive = true;
    const upsert = (m: Msg) => setMsgs((prev) => messageWindow(prev, m));
    const syncLatest = async () => {
      const { data, error } = await supabase
        .from("messages")
        .select("*")
        .or(friendHistoryFilter(me.id, friend.id))
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(MESSAGE_WINDOW);
      if (!alive || error) return;
      const rows = data ?? [];
      setMsgs((prev) => reconcileHistoryPage(prev, rows.slice().reverse(), true));
      setHasOlder(rows.length === MESSAGE_WINDOW);
      readPulse.current?.notifyDataChange(
        rows
          .filter((message) => message.receiver_id === me.id && !message.read_at)
          .map((m) => m.id),
      );
    };
    const onOnline = () => void syncLatest().catch(() => {});
    const onVisibility = () => {
      if (document.visibilityState === "visible") void syncLatest().catch(() => {});
    };
    const handleStatus = createRealtimeReconnectHandler(() => void syncLatest().catch(() => {}));
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisibility);
    const mine = (m: Msg) =>
      (m.sender_id === friend.id && m.receiver_id === me.id) ||
      (m.sender_id === me.id && m.receiver_id === friend.id);
    const onInsert = (p: { new: Record<string, unknown> }) => {
      const m = p.new as Msg;
      if (!mine(m)) return;
      upsert(m);
      if (m.receiver_id === me.id) readPulse.current?.notifyDataChange([m.id]);
    };
    const ch = supabase
      .channel(`msgs-${friend.id}-${Math.random().toString(36).slice(2)}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages", filter: `receiver_id=eq.${me.id}` },
        onInsert,
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages", filter: `sender_id=eq.${me.id}` },
        onInsert,
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "messages", filter: `sender_id=eq.${me.id}` },
        (p) => {
          const m = p.new as Msg;
          if (mine(m)) upsert(m);
        },
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "messages", filter: `receiver_id=eq.${me.id}` },
        (p) => {
          const m = p.new as Msg;
          if (mine(m)) upsert(m);
        },
      )
      .subscribe(handleStatus);
    return () => {
      alive = false;
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisibility);
      supabase.removeChannel(ch);
    };
  }, [me.id, friend.id]);

  const lastMsg = msgs[msgs.length - 1];
  useEffect(() => {
    if (atBottom || lastMsg?.sender_id === me.id)
      end.current?.scrollIntoView({ behavior: "smooth" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [msgs.length]);
  useEffect(() => {
    if (friendTyping && atBottom) end.current?.scrollIntoView({ behavior: "smooth" });
  }, [friendTyping, atBottom]);

  async function insert(
    row: {
      body: string;
      image_path?: string;
      file_name?: string;
      file_type?: string;
      file_size?: number;
      video_duration?: number;
    },
    options?: { silent?: boolean },
  ) {
    const { data, error } = await supabase
      .from("messages")
      .insert({ sender_id: me.id, receiver_id: friend.id, ...row })
      .select()
      .single();
    if (error) {
      if (!options?.silent)
        toast.error(error.message.includes("速すぎ") ? error.message : "送信できませんでした");
      return false;
    }
    setBefore(null);
    setMsgs((prev) => messageWindow(prev, data));
    notifyEvent({ data: { kind: "message", id: data.id } }).catch(() => {});
    return true;
  }

  async function flushQueuedMessages() {
    if (typeof navigator !== "undefined" && !navigator.onLine) return;
    if (flushingQueue.current) return;
    flushingQueue.current = true;
    try {
      const pending = getQueuedTextMessages(me.id, friend.id);
      for (const item of pending) {
        const sent = await insert({ body: item.body }, { silent: true });
        if (!sent) break;
        removeQueuedTextMessage(item.id);
      }
    } finally {
      flushingQueue.current = false;
    }
  }

  useEffect(() => {
    const retry = () => {
      void flushQueuedMessages();
    };
    void flushQueuedMessages();
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
    // The queue belongs to this conversation; avoid restarting the retry loop on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [friend.id, me.id]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const body = text.trim();
    if (!body) return;
    if (body.length > 1000) {
      toast.error("メッセージは1000文字までです");
      return;
    }
    setText("");
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      enqueueTextMessage({ senderId: me.id, receiverId: friend.id, body });
      toast("オフラインのため送信待ちに保存しました");
      return;
    }
    if (!(await insert({ body }))) {
      enqueueTextMessage({ senderId: me.id, receiverId: friend.id, body });
      toast("送信できなかったため、通信復旧後に再試行できる送信待ちへ保存しました");
    }
  }

  async function sendFile(original: File, skipImageEditor = false) {
    if (!skipImageEditor && editImagesBeforeSend && original.type.startsWith("image/")) {
      const edited = await new Promise<File | null>((resolve) => {
        imageEditResolve.current = resolve;
        setImageToEdit(original);
      });
      if (!edited) return;
      return sendFile(edited, true);
    }
    if (uploadingRef.current) return;
    uploadingRef.current = true;
    setUploading(true);
    setProgress(0);
    setUploadStage("preparing");
    const controller = new AbortController();
    abortUpload.current = controller;
    const path = `${me.id}/${friend.id}/${crypto.randomUUID()}`;
    let uploaded = false;
    try {
      const file = await shrinkPhoto(original, {
        ...getChatPhotoOptions(me.id),
      });
      if (controller.signal.aborted) throw new Error("送信を中止しました");
      const invalid = mediaError(file.type, file.size);
      if (invalid) throw new Error(invalid);
      // Do not delay upload start while probing video metadata.
      const durationPromise = videoDuration(file);
      setUploadStage("uploading");
      await uploadChatFile(file, path, setProgress, controller.signal);
      uploaded = true;
      if (controller.signal.aborted) throw new Error("送信を中止しました");
      const duration = await durationPromise;
      const mimeType = mimeTypeForFile(file);
      const sent = await insert({
        body: "",
        image_path: path,
        file_name: file.name,
        file_type: mimeType,
        file_size: file.size,
        ...(duration === undefined ? {} : { video_duration: duration }),
      });
      if (!sent) await supabase.storage.from("chat-images").remove([path]);
    } catch (error) {
      if (uploaded) await supabase.storage.from("chat-images").remove([path]);
      toast.error(error instanceof Error ? error.message : "アップロードできませんでした");
    } finally {
      uploadingRef.current = false;
      setUploading(false);
      abortUpload.current = null;
    }
  }

  async function remove(m: Msg) {
    if (!confirm("このメッセージを削除しますか？相手の画面からも消えます。")) return;
    const { data: oldPath, error } = await supabase.rpc("delete_my_message", { m: m.id });
    if (error) {
      toast.error("削除できませんでした");
      return;
    }
    if (oldPath) supabase.storage.from("chat-images").remove([oldPath]);
    setMsgs((prev) =>
      prev.map((x) =>
        x.id === m.id
          ? {
              ...x,
              body: "",
              image_path: null,
              file_name: null,
              file_type: null,
              deleted_at: new Date().toISOString(),
            }
          : x,
      ),
    );
  }

  async function toggleMute() {
    await setMuted(me.id, friend.id, !muted);
    qc.invalidateQueries({ queryKey: ["mutes"] });
    toast(
      muted
        ? `${friend.display_name}さんの通知をオンにしました`
        : `${friend.display_name}さんの通知をオフにしました`,
    );
  }

  function markUnreadAndLeave() {
    markDeviceUnread(me.id, "friend", friend.id);
    toast("この端末で未読にしました");
    onBack();
  }

  return (
    <>
      <div className="flex items-center gap-2 border-b p-3">
        <Button
          variant="ghost"
          size="default"
          className="h-10 shrink-0 px-4 text-base font-semibold"
          aria-label="トーク一覧へ戻る"
          title="トーク一覧へ戻る"
          onClick={onBack}
        >
          戻る
        </Button>
        <UserAvatar
          userId={friend.id}
          name={friend.display_name}
          path={friend.avatar_path}
          className="h-8 w-8 text-sm"
        />
        <span className="min-w-0 flex-1 truncate font-bold">{friend.display_name}</span>
        <div
          className="flex max-w-[calc(100vw-10rem)] shrink-0 items-center gap-1 overflow-x-auto sm:max-w-none [&>*]:shrink-0"
          role="toolbar"
          aria-label="トーク操作"
        >
          <ChatDisplayToggle enabled={wideChat} onToggle={onToggleWideChat} />
          <ChatToolbarHelp kind="friend" />
          <Button
            size="icon"
            variant="ghost"
            aria-label="このトークを未読にする"
            title="未読にする（この端末のみ）"
            onClick={markUnreadAndLeave}
          >
            <Mail className="h-4 w-4" />
          </Button>
          <PinButton kind="friend" id={friend.id} />
          <Dialog open={backgroundOpen} onOpenChange={setBackgroundOpen}>
            <DialogTrigger asChild>
              <Button size="icon" variant="ghost" aria-label="このトークの背景を変更する">
                <Paintbrush className="h-4 w-4" />
              </Button>
            </DialogTrigger>
            <DialogContent>
              <ChatBackgroundSetting
                userId={me.id}
                conversationType="friend"
                conversationId={friend.id}
              />
            </DialogContent>
          </Dialog>
          <FriendAlbumDialog userId={me.id} friendId={friend.id} friendName={friend.display_name} />
          <Button
            size="icon"
            variant="ghost"
            aria-label={muted ? "このフレンドの通知をオンにする" : "このフレンドの通知をオフにする"}
            onClick={toggleMute}
          >
            {muted ? <BellOff className="h-4 w-4" /> : <Bell className="h-4 w-4" />}
          </Button>
          <Button
            size="icon"
            variant="ghost"
            aria-label="トーク内を検索"
            onClick={() => {
              setFindOpen((v) => !v);
              setFind("");
            }}
          >
            <Search className="h-4 w-4" />
          </Button>
          <ChatHistorySearch
            kind="friend"
            conversationId={friend.id}
            myId={me.id}
            participants={[
              { id: me.id, name: "自分" },
              { id: friend.id, name: friend.display_name },
            ]}
          />
          <ChatExportButton
            kind="friend"
            conversationId={friend.id}
            myId={me.id}
            conversationName={friend.display_name}
            participants={{ [me.id]: me.display_name, [friend.id]: friend.display_name }}
          />
          <ScheduleDialog me={me} friend={friend} />
          <Button
            size="icon"
            variant="secondary"
            aria-label="音声通話"
            onClick={() => onCall("audio")}
          >
            <Phone className="h-4 w-4" />
          </Button>
          <Button size="icon" aria-label="ビデオ通話" onClick={() => onCall("video")}>
            <Video className="h-4 w-4" />
          </Button>
        </div>
      </div>
      {findOpen && (
        <div className="flex items-center gap-2 border-b p-2">
          <Input
            autoFocus
            value={find}
            onChange={(e) => setFind(e.target.value)}
            placeholder="トーク内のことばを検索"
            aria-label="トーク内のことばを検索"
            className="rounded-full"
          />
          <span className="shrink-0 text-xs text-muted-foreground">
            {fq ? `${shown.length}件` : ""}
          </span>
          <Button
            size="icon"
            variant="ghost"
            aria-label="検索を閉じる"
            onClick={() => {
              setFindOpen(false);
              setFind("");
            }}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      )}
      <div className="relative min-h-0 flex-1">
        <div
          ref={scroller}
          onScroll={(e) => {
            const el = e.currentTarget;
            setAtBottom(el.scrollHeight - el.scrollTop - el.clientHeight < 120);
            const bounds = el.getBoundingClientRect();
            const visible = Array.from(
              el.querySelectorAll<HTMLElement>("[data-read-position]"),
            ).filter((node) => {
              const rect = node.getBoundingClientRect();
              return rect.bottom > bounds.top && rect.top < bounds.bottom;
            });
            const messageId = visible.at(-1)?.dataset["readPosition"];
            if (messageId && messageId !== lastPositionSaved.current) {
              if (positionSaveTimer.current) clearTimeout(positionSaveTimer.current);
              positionSaveTimer.current = setTimeout(() => {
                lastPositionSaved.current = messageId;
                void saveChatReadPosition("friend", friend.id, messageId).catch(() => {
                  lastPositionSaved.current = null;
                });
              }, 700);
            }
          }}
          className="h-full space-y-2 overflow-y-auto bg-muted p-4"
          data-chat-background={chatBackground}
          style={getChatBackgroundStyle(chatBackground)}
        >
          <div className="flex justify-center gap-2">
            {hasOlder && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  const first = msgs[0];
                  setBefore(first ? { created_at: first.created_at, id: first.id } : null);
                }}
              >
                以前のメッセージ
              </Button>
            )}
            {before && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  scrollToLatestAfterLoad.current = true;
                  setBefore(null);
                }}
              >
                最新に戻る
              </Button>
            )}
          </div>
          {fq && shown.length === 0 && (
            <p className="text-center text-sm text-muted-foreground">見つかりませんでした</p>
          )}
          {shown.map((m, index) => {
            const isMine = m.sender_id === me.id;
            const deleted = !!m.deleted_at;
            const album = decodeAlbumMetadata(m.body);
            const location = decodeSharedLocation(m.body);
            return (
              <Fragment key={m.id}>
                <ChatDateSeparator current={m.created_at} previous={shown[index - 1]?.created_at} />
                <div
                  id={`msg-${m.id}`}
                  data-read-position={m.id}
                  className={`group flex scroll-mt-4 items-end gap-1 rounded-2xl transition-colors ${isMine ? "justify-end" : "justify-start"}`}
                >
                  {isMine && !deleted && (
                    <button
                      onClick={() => remove(m)}
                      aria-label="メッセージを削除"
                      className="rounded-full p-1.5 text-muted-foreground opacity-60 hover:bg-card hover:text-destructive group-hover:opacity-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                  {isMine && !deleted && (
                    <ReactionPicker side="right" onPick={(e) => reactions.toggle(m.id, e)} />
                  )}
                  <div
                    className={`flex max-w-[75%] flex-col ${isMine ? "items-end" : "items-start"}`}
                  >
                    <div
                      className={`max-w-full whitespace-pre-wrap break-words rounded-3xl px-4 py-2 shadow-sm ${isMine ? "rounded-br-md bg-bubble-me text-bubble-me-foreground" : "rounded-bl-md bg-bubble-them"}`}
                    >
                      {deleted ? (
                        <span className="italic opacity-70">メッセージは削除されました</span>
                      ) : (
                        <>
                          {m.image_path && (
                            <Attachment
                              path={m.image_path}
                              name={m.file_name ?? "ファイル"}
                              type={m.file_type ?? ""}
                              size={m.file_size ?? null}
                            />
                          )}
                          {m.reply_to_id && (
                            <ReplyQuote parent={msgs.find((x) => x.id === m.reply_to_id)} />
                          )}
                          {album ? (
                            <div className="text-sm">
                              <p className="font-semibold">アルバム：{album.albumName}</p>
                              {album.caption && <p>{album.caption}</p>}
                            </div>
                          ) : location ? (
                            <LocationCard location={location} />
                          ) : isRetiredStickerMessage(m.body) ? (
                            <p className="text-sm italic text-muted-foreground">
                              スタンプ機能は終了しました
                            </p>
                          ) : (
                            <FormattedText body={m.body} />
                          )}
                        </>
                      )}
                      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs opacity-80">
                        <span>
                          {m.edited_at && "編集済み・"}
                          {isMine ? "送信 " : ""}
                          <time dateTime={m.created_at}>{time(m.created_at, locale)}</time>
                        </span>
                        {isMine &&
                          !deleted &&
                          (m.read_at ? (
                            <span>
                              既読{" "}
                              <time dateTime={m.read_at}>
                                {new Date(m.read_at).toLocaleDateString("ja-JP", {
                                  month: "numeric",
                                  day: "numeric",
                                })}{" "}
                                {time(m.read_at, locale)}
                              </time>
                            </span>
                          ) : (
                            <span>未読</span>
                          ))}
                      </div>
                    </div>
                    {!deleted && (
                      <ReactionChips
                        items={reactions.forMessage(m.id)}
                        onToggle={(e) => reactions.toggle(m.id, e)}
                      />
                    )}
                    <div className="flex flex-wrap items-center gap-1">
                      {!deleted && isMine && (
                        <EditMessage
                          kind="friend"
                          message={m}
                          onEdited={(body, at) =>
                            setMsgs((prev) =>
                              prev.map((x) => (x.id === m.id ? { ...x, body, edited_at: at } : x)),
                            )
                          }
                        />
                      )}
                      {!deleted && m.body && <CopyMessage body={m.body} />}
                      {!deleted && (
                        <MessageThread
                          kind="friend"
                          message={m}
                          myId={me.id}
                          targetId={friend.id}
                        />
                      )}
                      {!deleted && m.body.trim() && (
                        <MessageForwarder
                          body={m.body}
                          currentUserId={me.id}
                          sourceKind="friend"
                          sourceId={friend.id}
                          friends={forwardFriends}
                          groups={forwardGroups}
                        />
                      )}
                    </div>
                  </div>
                  {!isMine && !deleted && (
                    <ReactionPicker side="left" onPick={(e) => reactions.toggle(m.id, e)} />
                  )}
                </div>
              </Fragment>
            );
          })}
          {friendTyping && (
            <p role="status" className="flex items-center gap-1 px-2 text-xs text-muted-foreground">
              <span className="inline-flex gap-0.5">
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted-foreground" />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted-foreground [animation-delay:150ms]" />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted-foreground [animation-delay:300ms]" />
              </span>
              {friend.display_name}さんが入力中…
            </p>
          )}
          <div ref={end} />
        </div>
        {!atBottom && (
          <Button
            type="button"
            size="sm"
            className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full shadow-md"
            onClick={() => end.current?.scrollIntoView({ behavior: "smooth" })}
          >
            ↓ 最新のメッセージへ
          </Button>
        )}
      </div>
      {queuedCount > 0 && (
        <div
          role="status"
          className="flex items-center gap-2 border-t bg-amber-50 px-3 py-2 text-xs text-amber-900"
        >
          <span className="mr-auto">
            送信待ち {queuedCount}件。通信が復旧すると自動送信します。
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void flushQueuedMessages()}
          >
            今すぐ再試行
          </Button>
        </div>
      )}
      {uploading && (
        <div role="status" className="flex items-center gap-2 border-t px-3 py-1 text-xs">
          <span className="mr-auto">
            {uploadStage === "preparing" ? "ファイルを準備中…" : "送信中"}
          </span>
          <progress
            aria-label="ファイル送信進捗"
            value={progress}
            max={100}
            className="min-w-0 flex-1"
          />
          <span>{progress}%</span>
          <Button variant="ghost" size="sm" onClick={() => abortUpload.current?.abort()}>
            中止
          </Button>
        </div>
      )}
      <details className="border-t px-3 py-2">
        <summary className="cursor-pointer text-xs font-semibold text-muted-foreground">
          定型文を挿入
        </summary>
        <div className="pt-2">
          <QuickReplies onSelect={(reply) => onType(text ? `${text}\n${reply}` : reply)} />
        </div>
      </details>
      <form
        data-chat-composer
        ref={formRef}
        onSubmit={send}
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes("Files")) {
            e.preventDefault();
            setDragging(true);
          }
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          sendMany([...e.dataTransfer.files]);
        }}
        className={`flex items-end gap-2 border-t p-3 transition-colors ${dragging ? "bg-primary/10" : ""}`}
      >
        <input
          ref={fileRef}
          type="file"
          className="hidden"
          multiple
          onChange={(e) => {
            const fs = [...(e.target.files ?? [])];
            e.target.value = "";
            sendMany(fs);
          }}
        />
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="rounded-full"
          aria-label="写真・動画・ファイルを送る"
          disabled={uploading}
          onClick={() => fileRef.current?.click()}
        >
          <Paperclip className="h-4 w-4" />
        </Button>
        <Button
          type="button"
          size="icon"
          variant={editImagesBeforeSend ? "secondary" : "ghost"}
          className="rounded-full"
          aria-label={
            editImagesBeforeSend ? "送信前の画像編集を無効にする" : "送信前に画像を編集する"
          }
          aria-pressed={editImagesBeforeSend}
          title="画像編集"
          disabled={uploading}
          onClick={() => setEditImagesBeforeSend((enabled) => !enabled)}
        >
          <Pencil className="h-4 w-4" />
        </Button>
        <ShareLocationButton disabled={uploading} onShare={(body) => insert({ body })} />
        <TextEditor
          value={text}
          onChange={onType}
          disabled={uploading}
          onSubmit={() => formRef.current?.requestSubmit()}
          onFiles={sendMany}
        />
        <VoiceRecorder disabled={uploading} onDone={(f) => void sendFile(f)} />
        <Button
          size="icon"
          className="rounded-full"
          aria-label="送信"
          disabled={uploading || !text.trim()}
        >
          <Send className="h-4 w-4" />
        </Button>
      </form>
      {imageToEdit && (
        <ChatImageEditor
          file={imageToEdit}
          onSave={(file) => {
            const resolve = imageEditResolve.current;
            imageEditResolve.current = null;
            setImageToEdit(null);
            resolve?.(file);
          }}
          onUseOriginal={() => {
            const resolve = imageEditResolve.current;
            imageEditResolve.current = null;
            setImageToEdit(null);
            resolve?.(imageToEdit);
          }}
          onCancel={() => {
            const resolve = imageEditResolve.current;
            imageEditResolve.current = null;
            setImageToEdit(null);
            resolve?.(null);
          }}
        />
      )}
    </>
  );
}

function Attachment({
  path,
  name,
  type,
  size,
}: {
  path: string;
  name: string;
  type: string;
  size: number | null;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [broken, setBroken] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  useEffect(() => {
    let alive = true;
    signedUrl("chat-images", path, type.startsWith("image/") ? CHAT_IMAGE_8K : undefined).then(
      (u) => {
        if (alive) setUrl(u);
      },
    );
    return () => {
      alive = false;
    };
  }, [path, type]);
  if (!url) return <div className="mb-1 h-24 w-40 animate-pulse rounded-2xl bg-foreground/10" />;
  if (!broken && type.startsWith("image/"))
    return (
      <>
        <AttachmentActions url={url} name={name} kind="image" mimeType={type}>
          <a href={url} target="_blank" rel="noreferrer">
            <img
              loading="lazy"
              decoding="async"
              src={url}
              alt={name}
              onError={() => setBroken(true)}
              onClick={(event) => {
                event.preventDefault();
                setLightboxOpen(true);
              }}
              className="max-h-72 cursor-zoom-in rounded-2xl object-contain"
            />
          </a>
        </AttachmentActions>
        {lightboxOpen && (
          <ImageLightbox url={url} name={name} onClose={() => setLightboxOpen(false)} />
        )}
      </>
    );
  if (!broken && type.startsWith("video/"))
    return (
      <AttachmentActions url={url} name={name} kind="video" mimeType={type}>
        <video
          preload="metadata"
          src={url}
          controls
          playsInline
          onError={() => setBroken(true)}
          className="block max-h-72 max-w-full rounded-2xl object-contain sm:max-h-[240px] sm:max-w-[360px]"
        />
      </AttachmentActions>
    );
  if (!broken && type.startsWith("audio/"))
    return (
      <AttachmentActions url={url} name={name} kind="audio" mimeType={type}>
        <VoiceAudioPlayer url={url} onBroken={() => setBroken(true)} />
      </AttachmentActions>
    );
  return (
    <AttachmentActions url={url} name={name} kind="file" mimeType={type}>
      <a
        href={url}
        target="_blank"
        rel="noreferrer"
        download={name}
        className="mb-1 flex items-center gap-2 rounded-2xl bg-card/60 p-2 text-foreground"
      >
        <FileText className="h-5 w-5 shrink-0" />
        <span className="min-w-0 flex-1 truncate text-sm">
          {name}
          {size ? (
            <span className="ml-1 text-xs opacity-70">
              (
              {size >= 1024 ** 3
                ? `${(size / 1024 ** 3).toFixed(2)}GB`
                : `${(size / 1024 / 1024).toFixed(1)}MB`}
              )
            </span>
          ) : null}
        </span>
        <Download className="h-4 w-4 shrink-0" />
      </a>
    </AttachmentActions>
  );
}

function toLocalInput(d: Date) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

function ScheduleDialog({ me, friend }: { me: Profile; friend: Profile }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [body, setBody] = useState("");
  const [when, setWhen] = useState("");
  const list = useQuery({
    queryKey: ["scheduled", friend.id],
    enabled: open,
    queryFn: async () =>
      (
        await supabase
          .from("scheduled_messages")
          .select("id, body, send_at")
          .eq("receiver_id", friend.id)
          .order("send_at")
      ).data ?? [],
  });

  useEffect(() => {
    if (open && !when) setWhen(toLocalInput(new Date(Date.now() + 60 * 60 * 1000)));
  }, [open, when]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const t = new Date(when);
    if (!body.trim()) {
      toast.error("メッセージを入力してください");
      return;
    }
    if (isNaN(t.getTime()) || t.getTime() < Date.now() + 60 * 1000) {
      toast.error("送る時間は1分以上あとにしてください");
      return;
    }
    const { error } = await supabase.from("scheduled_messages").insert({
      sender_id: me.id,
      receiver_id: friend.id,
      body: body.trim(),
      send_at: t.toISOString(),
    });
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(
      `${t.toLocaleString("ja-JP", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}に送ります`,
    );
    setBody("");
    qc.invalidateQueries({ queryKey: ["scheduled", friend.id] });
  }
  async function cancel(id: string) {
    await supabase.from("scheduled_messages").delete().eq("id", id);
    qc.invalidateQueries({ queryKey: ["scheduled", friend.id] });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="icon" variant="ghost" aria-label="予約送信">
          <Clock className="h-4 w-4" />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>予約送信</DialogTitle>
          <DialogDescription>
            {friend.display_name}さんに、決めた時間にメッセージを送ります。
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="space-y-3">
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            maxLength={1000}
            rows={3}
            placeholder="送るメッセージ"
            className="w-full rounded-2xl border bg-background p-3 text-sm"
          />
          <Input
            type="datetime-local"
            value={when}
            min={toLocalInput(new Date())}
            onChange={(e) => setWhen(e.target.value)}
            aria-label="送る日時"
          />
          <Button className="w-full">予約する</Button>
        </form>
        <div>
          <h3 className="text-sm font-bold">予約中のメッセージ</h3>
          {list.data?.length === 0 && (
            <p className="mt-1 text-sm text-muted-foreground">ありません</p>
          )}
          <ul className="mt-2 space-y-2">
            {list.data?.map((s) => (
              <li key={s.id} className="flex items-start gap-2 rounded-2xl bg-muted p-3 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-primary">
                    {new Date(s.send_at).toLocaleString("ja-JP", {
                      month: "numeric",
                      day: "numeric",
                      weekday: "short",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </p>
                  <p className="truncate">{s.body}</p>
                </div>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label="予約を取り消す"
                  onClick={() => cancel(s.id)}
                >
                  <X className="h-4 w-4" />
                </Button>
              </li>
            ))}
          </ul>
        </div>
      </DialogContent>
    </Dialog>
  );
}
