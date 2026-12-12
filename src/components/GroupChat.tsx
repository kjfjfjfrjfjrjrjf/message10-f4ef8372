import { VoiceAudioPlayer } from "@/components/VoiceAudioPlayer";
import { ChatImageEditor } from "@/components/ChatImageEditor";
import { QuickReplies } from "@/components/QuickReplies";
import {
  CopyMessage,
  VoiceRecorder,
  ReplyQuote,
  FormattedText,
  TextEditor,
  EditMessage,
  MessageThread,
  historyCursorFilter,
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
import { GroupReadReceipts, type ReadReceipt } from "@/components/GroupReadReceipts";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useChatDraft } from "@/hooks/use-chat-draft";
import { scrollChatToEndAfterRender } from "@/lib/chat-scroll";
import {
  Search,
  X,
  Send,
  Paperclip,
  Trash2,
  Bell,
  BellOff,
  UsersRound,
  Plus,
  LogOut,
  Pencil,
  FileText,
  Download,
  BookUser,
  UserPlus,
  Check,
  Copy,
  Share2,
  Mail,
  Paintbrush,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { QRCodeSVG } from "qrcode.react";
import { FriendQrScanner } from "@/components/FriendQrScanner";
import {
  getProfiles,
  signedUrl,
  CHAT_IMAGE_8K,
  chatState,
  type Group,
  type Profile,
} from "@/lib/data";
import { notifyEvent } from "@/lib/notify.functions";
import { createRealtimeReconnectHandler } from "@/lib/realtime-recovery";
import {
  inviteGroupMembers,
  getGroupPendingInvites,
  cancelGroupInvite,
  requestGroupJoin,
  getGroupJoinRequests,
  respondGroupJoinRequest,
  kickGroupMember,
} from "@/lib/group-invites";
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
import { useReactions } from "@/lib/chat-extras";
import { markDeviceUnread } from "@/lib/device-unread";
import { markReadAndTouchLastSeen, startReadPulse } from "@/lib/read-receipts";
import { createQueryRefresh } from "@/lib/query-refresh";
import { AttachmentActions } from "@/components/AttachmentActions";
import { ImageLightbox } from "@/components/ImageLightbox";
import { ChatHistorySearch } from "@/components/ChatHistorySearch";
import { ChatExportButton } from "@/components/ChatExportButton";
import { LocationCard, ShareLocationButton } from "@/components/LocationShare";
import {
  displayMentionText,
  encodeMention,
  getMentionQuery,
  insertMentionAtQuery,
} from "@/lib/group-mentions";
import { MessageForwarder } from "@/components/MessageForwarder";
import { GroupBoardDialog } from "@/components/GroupBoardDialog";
import { decodeAlbumMetadata, decodeNoteEvent } from "@/lib/group-board";
import {
  decodeSharedLocation,
  isRetiredStickerMessage,
  visibleMessagesForUser,
} from "@/lib/chat-events";
import { GroupWeeklySummary } from "@/components/GroupWeeklySummary";
import { ChatDisplayToggle, ChatToolbarHelp } from "@/components/ChatToolbarHelp";
import {
  enqueueTextMessage,
  getQueuedTextMessages,
  removeQueuedTextMessage,
  subscribeToSendQueue,
} from "@/lib/message-send-queue";
import { ChatBackgroundSetting } from "@/components/ChatBackgroundSetting";
import { getChatBackgroundStyle } from "@/lib/chat-backgrounds";
import { useChatBackground } from "@/hooks/use-chat-background";
import { loadChatReadPosition, saveChatReadPosition } from "@/lib/chat-read-positions";
import { localizedUiText } from "@/lib/app-i18n";
import { useUiPreferences } from "@/lib/ui-preferences";

type GMsg = {
  edited_at?: string | null;
  reply_to_id?: string | null;
  id: string;
  group_id: string;
  sender_id: string;
  body: string;
  created_at: string;
  image_path?: string | null;
  file_name?: string | null;
  file_type?: string | null;
  file_size?: number | null;
  deleted_at?: string | null;
};
type Member = { user_id: string; last_read_at: string };

const time = (d: string) =>
  new Date(d).toLocaleTimeString("ja-JP", { hour: "2-digit", minute: "2-digit" });

export function JoinGroupDialog() {
  const { language } = useUiPreferences();
  const [open, setOpen] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    const normalized = code
      .normalize("NFKC")
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "");
    if (!/^[A-Z0-9]{15}$/.test(normalized)) {
      toast.error("グループコードは15桁の英数字で入力してください");
      return;
    }
    setBusy(true);
    try {
      await requestGroupJoin(normalized);
      toast.success("参加申請を送りました。管理者の承認を待ってください");
      setCode("");
      setOpen(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "参加申請を送れませんでした");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          {localizedUiText(language, "コードで参加", "Join with code")}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {localizedUiText(language, "グループコードで参加", "Join a group with a code")}
          </DialogTitle>
          <DialogDescription>
            {localizedUiText(
              language,
              "15桁の英数字を入力すると管理者へ参加申請が届きます。",
              "Enter the 15-character code to send a join request to the group admin.",
            )}
          </DialogDescription>
        </DialogHeader>
        <div className="flex gap-2">
          <Input
            value={code}
            maxLength={15}
            autoCapitalize="characters"
            placeholder="例：AB12CD34EF56G78"
            onChange={(e) =>
              setCode(
                e.target.value
                  .normalize("NFKC")
                  .toUpperCase()
                  .replace(/[^A-Z0-9]/g, ""),
              )
            }
            aria-label="15桁のグループコード"
          />
          <Button type="button" variant="outline" onClick={() => setScanOpen(true)}>
            {localizedUiText(language, "QR読取", "Scan QR")}
          </Button>
        </div>
        <Button disabled={busy || code.length !== 15} onClick={submit}>
          {busy ? "Sending…" : localizedUiText(language, "参加申請を送る", "Send join request")}
        </Button>
      </DialogContent>
      <FriendQrScanner
        open={scanOpen}
        onOpenChange={setScanOpen}
        onRead={(value) => {
          const normalized = value
            .normalize("NFKC")
            .toUpperCase()
            .replace(/[^A-Z0-9]/g, "");
          if (normalized.length !== 15) {
            toast.error("グループコードのQRではありません。15桁のコードを読み取ってください");
            return;
          }
          setCode(normalized);
          toast.success("グループコードを読み取りました");
        }}
      />
    </Dialog>
  );
}

/** Dialog to make a new group from friends. */
export function CreateGroupDialog({
  friends,
  onCreated,
}: {
  friends: Profile[];
  onCreated: (id: string) => void;
}) {
  const { language } = useUiPreferences();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  async function create() {
    setBusy(true);
    const { data, error } = await supabase.rpc("create_group", { _name: name, _members: picked });
    setBusy(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("グループを作りました。招待した人に「参加しますか？」の確認が届きます");
    setOpen(false);
    setName("");
    setPicked([]);
    onCreated(data as string);
  }
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="ghost" aria-label="グループを作る">
          <Plus className="h-4 w-4" />
          作成
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{localizedUiText(language, "グループを作る", "Create a group")}</DialogTitle>
          <DialogDescription>
            名前を決めて、招待するフレンドを選んでください。招待された人が「参加する」を押すとグループに入ります。
          </DialogDescription>
        </DialogHeader>
        <Input
          placeholder="グループ名（30文字まで）"
          maxLength={30}
          value={name}
          onChange={(e) => setName(e.target.value)}
          aria-label="グループ名"
        />
        <FriendPicker friends={friends} picked={picked} setPicked={setPicked} />
        <Button disabled={busy || !name.trim() || !picked.length} onClick={create}>
          {localizedUiText(
            language,
            `${picked.length}人を招待してグループを作る`,
            `Invite ${picked.length} people and create group`,
          )}
        </Button>
      </DialogContent>
    </Dialog>
  );
}

function FriendPicker({
  friends,
  picked,
  setPicked,
}: {
  friends: Profile[];
  picked: string[];
  setPicked: (f: (p: string[]) => string[]) => void;
}) {
  if (!friends.length)
    return <p className="text-sm text-muted-foreground">招待できるフレンドがいません</p>;
  return (
    <ul className="max-h-64 space-y-1 overflow-y-auto">
      {friends.map((f) => (
        <li key={f.id}>
          <label className="flex items-center gap-3 rounded-xl p-2 hover:bg-muted">
            <Checkbox
              checked={picked.includes(f.id)}
              onCheckedChange={(c) =>
                setPicked((p) => (c ? [...p, f.id] : p.filter((x) => x !== f.id)))
              }
            />
            <UserAvatar name={f.display_name} path={f.avatar_path} className="h-7 w-7 text-xs" />
            {f.display_name}
          </label>
        </li>
      ))}
    </ul>
  );
}

export function GroupConversation({
  me,
  group,
  friends,
  groups,
  wideChat,
  onToggleWideChat,
  onBack,
  onLeft,
}: {
  me: Profile;
  group: Group;
  friends: Profile[];
  groups: Group[];
  wideChat: boolean;
  onToggleWideChat: () => void;
  onBack: () => void;
  onLeft: () => void;
}) {
  const qc = useQueryClient();
  const [msgs, setMsgs] = useState<GMsg[]>([]);
  const draftKey = `soratalk-draft-${me.id}-group-${group.id}`;
  const [text, setText] = useChatDraft(draftKey);
  const [queuedCount, setQueuedCount] = useState(0);
  const flushingQueue = useRef(false);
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
  const [backgroundOpen, setBackgroundOpen] = useState(false);
  const chatBackground = useChatBackground(me.id, "group", group.id);
  const scroller = useRef<HTMLDivElement>(null);
  const positionSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastPositionSaved = useRef<string | null>(null);
  const readPulse = useRef<ReturnType<typeof startReadPulse> | null>(null);
  useEffect(
    () => () => {
      abortUpload.current?.abort();
      imageEditResolve.current?.(null);
      imageEditResolve.current = null;
    },
    [],
  );
  useEffect(
    () => () => {
      if (positionSaveTimer.current) clearTimeout(positionSaveTimer.current);
    },
    [],
  );
  const end = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const [dragging, setDragging] = useState(false);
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
  const reactions = useReactions("group", group.id, me.id);
  const [findOpen, setFindOpen] = useState(false);
  const [find, setFind] = useState("");
  useEffect(() => {
    const update = () => setQueuedCount(getQueuedTextMessages(me.id, undefined, group.id).length);
    update();
    return subscribeToSendQueue(update);
  }, [group.id, me.id]);
  const fq = find.trim().toLowerCase();
  const chatMessages = visibleMessagesForUser(msgs, me.id).filter(
    (message) => !decodeNoteEvent(message.body) && !decodeAlbumMetadata(message.body),
  );
  const shown = fq
    ? chatMessages.filter(
        (m) =>
          !m.deleted_at &&
          (m.body.toLowerCase().includes(fq) || (m.file_name ?? "").toLowerCase().includes(fq)),
      )
    : chatMessages;
  const [typers, setTypers] = useState<Record<string, string>>({});
  const [atBottom, setAtBottom] = useState(true);
  const scrollToLatestAfterLoad = useRef(false);
  const typingCh = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const lastTypingSent = useRef(0);
  useEffect(() => {
    const timers = new Map<string, ReturnType<typeof setTimeout>>();
    const ch = supabase
      .channel(`typing-group-${group.id}`, { config: { broadcast: { self: false } } })
      .on("broadcast", { event: "typing" }, ({ payload }) => {
        const from = payload?.from;
        const name = payload?.name;
        if (typeof from !== "string" || from === me.id) return;
        setTypers((t) => ({ ...t, [from]: typeof name === "string" ? name : "メンバー" }));
        clearTimeout(timers.get(from));
        timers.set(
          from,
          setTimeout(
            () =>
              setTypers((t) => {
                const n = { ...t };
                delete n[from];
                return n;
              }),
            4000,
          ),
        );
      })
      .subscribe();
    typingCh.current = ch;
    return () => {
      timers.forEach(clearTimeout);
      setTypers({});
      typingCh.current = null;
      supabase.removeChannel(ch);
    };
  }, [group.id, me.id]);
  const onType = (v: string) => {
    setText(v);
    const now = Date.now();
    if (v && now - lastTypingSent.current > 2000 && typingCh.current) {
      lastTypingSent.current = now;
      void typingCh.current.send({
        type: "broadcast",
        event: "typing",
        payload: { from: me.id, name: me.display_name },
      });
    }
  };
  const typingNames = Object.values(typers);

  const members = useQuery({
    queryKey: ["group-members", group.id],
    queryFn: async () => {
      const { data } = await supabase
        .from("group_members")
        .select("user_id, last_read_at")
        .eq("group_id", group.id);
      const rows = (data ?? []) as Member[];
      const profiles = await getProfiles(rows.map((r) => r.user_id));
      return { rows, profiles: new Map(profiles.map((p) => [p.id, p])) };
    },
  });

  useEffect(() => {
    chatState.openGroupId = group.id;
    const refresh = createQueryRefresh(qc);
    const markRead = async () => {
      await markReadAndTouchLastSeen("group", group.id);
      // Unread counts reuse this cache, including the DB-owned last_read_at.
      refresh.invalidate(["groups"]);
      refresh.invalidate(["group-unread"]);
      refresh.invalidate(["group-reads", group.id]);
      refresh.invalidate(["friends", "last-sign-in"]);
    };
    const pulse = startReadPulse({
      channelName: `read-group-${group.id}`,
      event: "read-pulse",
      markRead,
      onPeerPulse: () => {
        refresh.invalidate(["group-reads", group.id]);
        refresh.invalidate(["group-members", group.id]);
      },
    });
    readPulse.current = pulse;
    return () => {
      if (chatState.openGroupId === group.id) chatState.openGroupId = null;
      readPulse.current = null;
      pulse.stop();
      refresh.dispose();
    };
  }, [group.id, me.id, qc]);

  useEffect(() => {
    let history = supabase
      .from("group_messages")
      .select("*")
      .eq("group_id", group.id)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(MESSAGE_WINDOW);
    if (before) history = history.or(historyCursorFilter(before));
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
      if (!before) {
        void loadChatReadPosition("group", group.id)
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
                  .from("group_messages")
                  .select("*")
                  .eq("id", position.lastReadMessageId!)
                  .eq("group_id", group.id)
                  .maybeSingle();
                if (!alive || !savedMessage) return;
                const cursor = {
                  created_at: savedMessage.created_at,
                  id: savedMessage.id,
                };
                const { data: preceding, error: precedingError } = await supabase
                  .from("group_messages")
                  .select("*")
                  .eq("group_id", group.id)
                  .or(historyCursorFilter(cursor))
                  .order("created_at", { ascending: false })
                  .order("id", { ascending: false })
                  .limit(MESSAGE_WINDOW - 1);
                if (!alive || precedingError) return;
                setMsgs([...(preceding ?? []).reverse(), savedMessage as GMsg]);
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
      readPulse.current?.notifyDataChange(
        (data ?? []).filter((m) => m.sender_id !== me.id).map((m) => m.id),
      );
    });
    return () => {
      alive = false;
    };
  }, [group.id, me.id, before]);

  useEffect(() => {
    let alive = true;
    const refresh = createQueryRefresh(qc);
    const upsert = (m: GMsg) => setMsgs((prev) => messageWindow(prev, m));
    const syncLatest = async () => {
      const { data, error } = await supabase
        .from("group_messages")
        .select("*")
        .eq("group_id", group.id)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(MESSAGE_WINDOW);
      if (!alive || error) return;
      const rows = data ?? [];
      setMsgs((prev) => reconcileHistoryPage(prev, rows.slice().reverse(), true));
      setHasOlder(rows.length === MESSAGE_WINDOW);
      readPulse.current?.notifyDataChange(
        rows.filter((m) => m.sender_id !== me.id).map((m) => m.id),
      );
    };
    const onOnline = () => void syncLatest().catch(() => {});
    const onVisibility = () => {
      if (document.visibilityState === "visible") void syncLatest().catch(() => {});
    };
    const handleStatus = createRealtimeReconnectHandler(() => void syncLatest().catch(() => {}));
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisibility);
    const ch = supabase
      .channel(`group-${group.id}-${Math.random().toString(36).slice(2)}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "group_messages",
          filter: `group_id=eq.${group.id}`,
        },
        (p) => {
          const m = p.new as GMsg;
          upsert(m);
          if (m.sender_id !== me.id) readPulse.current?.notifyDataChange([m.id]);
        },
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "group_messages",
          filter: `group_id=eq.${group.id}`,
        },
        (p) => upsert(p.new as GMsg),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "group_members", filter: `group_id=eq.${group.id}` },
        () => {
          refresh.invalidate(["group-members", group.id]);
          refresh.invalidate(["group-reads", group.id]);
          refresh.invalidate(["group-invites-pending", group.id]);
        },
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "group_invites", filter: `group_id=eq.${group.id}` },
        () => {
          refresh.invalidate(["group-invites-pending", group.id]);
        },
      )
      .subscribe(handleStatus);
    return () => {
      alive = false;
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisibility);
      refresh.dispose();
      supabase.removeChannel(ch);
    };
  }, [group.id, me.id, qc]);

  const lastMsg = msgs[msgs.length - 1];
  useEffect(() => {
    if (atBottom || lastMsg?.sender_id === me.id)
      end.current?.scrollIntoView({ behavior: "smooth" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [msgs.length]);
  useEffect(() => {
    if (typingNames.length && atBottom) end.current?.scrollIntoView({ behavior: "smooth" });
  }, [typingNames.length, atBottom]);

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
      .from("group_messages")
      .insert({ group_id: group.id, sender_id: me.id, ...row })
      .select()
      .single();
    if (error) {
      if (!options?.silent)
        toast.error(error.message.includes("速すぎ") ? error.message : "送信できませんでした");
      return false;
    }
    setBefore(null);
    setMsgs((prev) => messageWindow(prev, data));
    notifyEvent({ data: { kind: "group_message", id: data.id } }).catch(() => {});
    return true;
  }

  async function flushQueuedMessages() {
    if (typeof navigator !== "undefined" && !navigator.onLine) return;
    if (flushingQueue.current) return;
    flushingQueue.current = true;
    try {
      const pending = getQueuedTextMessages(me.id, undefined, group.id);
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
    const retry = () => void flushQueuedMessages();
    void flushQueuedMessages();
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
    // The queue belongs to this group; avoid restarting it on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [group.id, me.id]);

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
      enqueueTextMessage({ senderId: me.id, groupId: group.id, body });
      toast("オフラインのため送信待ちに保存しました");
      return;
    }
    if (!(await insert({ body }))) {
      enqueueTextMessage({ senderId: me.id, groupId: group.id, body });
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
    const path = `g/${group.id}/${crypto.randomUUID()}`;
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

  async function remove(m: GMsg) {
    if (!confirm("このメッセージを削除しますか？みんなの画面からも消えます。")) return;
    const { data: oldPath, error } = await supabase.rpc("delete_my_group_message", { m: m.id });
    if (error) {
      toast.error("削除できませんでした");
      return;
    }
    if (oldPath) supabase.storage.from("chat-images").remove([oldPath as string]);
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
    const { error } = await supabase.rpc("set_group_muted", { g: group.id, m: !group.muted });
    if (error) {
      toast.error("変更できませんでした");
      return;
    }
    qc.invalidateQueries({ queryKey: ["groups"] });
    toast(
      group.muted ? "このグループの通知をオンにしました" : "このグループの通知をオフにしました",
    );
  }

  function markUnreadAndLeave() {
    markDeviceUnread(me.id, "group", group.id);
    toast("この端末で未読にしました");
    onBack();
  }

  const rows = members.data?.rows ?? [];
  const profiles = members.data?.profiles;
  const mentionQuery = getMentionQuery(text);
  const mentionSuggestions = mentionQuery
    ? rows
        .map((row) => ({
          id: row.user_id,
          name: profiles?.get(row.user_id)?.display_name ?? "メンバー",
        }))
        .filter((person) =>
          person.name.toLocaleLowerCase("ja").includes(mentionQuery.query.toLocaleLowerCase("ja")),
        )
        .slice(0, 8)
    : [];
  const receiptIds = msgs.filter((m) => m.sender_id === me.id).map((m) => m.id);
  const receipts = useQuery({
    queryKey: ["group-reads", group.id, receiptIds],
    enabled: receiptIds.length > 0,
    refetchInterval: 5000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("group_message_reads")
        .select("message_id,user_id,read_at,profiles(display_name)")
        .eq("group_id", group.id)
        .in("message_id", receiptIds);
      if (error) throw error;
      return (data ?? []) as ReadReceipt[];
    },
  });
  const { receiptsByMessage, readUsersByMessage } = useMemo(() => {
    const byMessage = new Map<string, ReadReceipt[]>();
    const usersByMessage = new Map<string, Set<string>>();
    for (const receipt of receipts.data ?? []) {
      const messageReceipts = byMessage.get(receipt.message_id) ?? [];
      messageReceipts.push(receipt);
      byMessage.set(receipt.message_id, messageReceipts);
      const readUsers = usersByMessage.get(receipt.message_id) ?? new Set<string>();
      readUsers.add(receipt.user_id);
      usersByMessage.set(receipt.message_id, readUsers);
    }
    return { receiptsByMessage: byMessage, readUsersByMessage: usersByMessage };
  }, [receipts.data]);
  const otherMembers = rows.filter((row) => row.user_id !== me.id);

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
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-secondary text-primary">
          <UsersRound className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate font-bold">{group.name}</p>
          <p className="text-xs text-muted-foreground">{rows.length}人</p>
        </div>
        <div
          className="flex max-w-[calc(100vw-10rem)] shrink-0 items-center gap-1 overflow-x-auto sm:max-w-none [&>*]:shrink-0"
          role="toolbar"
          aria-label="グループトーク操作"
        >
          <ChatDisplayToggle enabled={wideChat} onToggle={onToggleWideChat} />
          <ChatToolbarHelp kind="group" />
          <Button
            size="icon"
            variant="ghost"
            aria-label="このトークを未読にする"
            title="未読にする（この端末のみ）"
            onClick={markUnreadAndLeave}
          >
            <Mail className="h-4 w-4" />
          </Button>
          <PinButton kind="group" id={group.id} />
          <Dialog open={backgroundOpen} onOpenChange={setBackgroundOpen}>
            <DialogTrigger asChild>
              <Button size="icon" variant="ghost" aria-label="このグループの背景を変更する">
                <Paintbrush className="h-4 w-4" />
              </Button>
            </DialogTrigger>
            <DialogContent>
              <ChatBackgroundSetting
                userId={me.id}
                conversationType="group"
                conversationId={group.id}
              />
            </DialogContent>
          </Dialog>
          <Button
            size="icon"
            variant="ghost"
            aria-label={
              group.muted ? "このグループの通知をオンにする" : "このグループの通知をオフにする"
            }
            onClick={toggleMute}
          >
            {group.muted ? <BellOff className="h-4 w-4" /> : <Bell className="h-4 w-4" />}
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
            kind="group"
            conversationId={group.id}
            myId={me.id}
            participants={rows.map((row) => ({
              id: row.user_id,
              name: profiles?.get(row.user_id)?.display_name ?? "メンバー",
            }))}
          />
          <ChatExportButton
            kind="group"
            conversationId={group.id}
            myId={me.id}
            conversationName={group.name}
            participants={
              new Map<string, string>([
                [me.id, me.display_name],
                ...Array.from(
                  profiles?.values() ?? [],
                  (profile) => [profile.id, profile.display_name] as [string, string],
                ),
              ])
            }
          />
          <GroupWeeklySummary groupId={group.id} groupName={group.name} />
          <GroupBoardDialog groupId={group.id} groupName={group.name} userId={me.id} />
          <GroupRosterDialog
            me={me}
            group={group}
            friends={friends}
            memberIds={rows.map((r) => r.user_id)}
            profiles={profiles}
          />
          <GroupInfoDialog
            me={me}
            group={group}
            friends={friends}
            memberIds={rows.map((r) => r.user_id)}
            profiles={profiles}
            onLeft={onLeft}
          />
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
                void saveChatReadPosition("group", group.id, messageId).catch(() => {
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
            const location = decodeSharedLocation(m.body);
            const who = profiles?.get(m.sender_id);
            const reads = receiptsByMessage.get(m.id) ?? [];
            return (
              <Fragment key={m.id}>
                <ChatDateSeparator current={m.created_at} previous={shown[index - 1]?.created_at} />
                <div
                  id={`msg-${m.id}`}
                  data-read-position={m.id}
                  className={`group flex scroll-mt-4 items-end gap-1.5 rounded-2xl transition-colors ${isMine ? "justify-end" : "justify-start"}`}
                >
                  {!isMine && (
                    <UserAvatar
                      name={who?.display_name ?? "?"}
                      path={who?.avatar_path}
                      className="h-7 w-7 shrink-0 text-xs"
                    />
                  )}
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
                    {!isMine && (
                      <p className="mb-0.5 px-2 text-[11px] font-bold text-muted-foreground">
                        {who?.display_name ?? "退出したメンバー"}
                      </p>
                    )}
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
                          {location ? (
                            <LocationCard location={location} />
                          ) : isRetiredStickerMessage(m.body) ? (
                            <p className="text-sm italic text-muted-foreground">
                              スタンプ機能は終了しました
                            </p>
                          ) : (
                            <FormattedText body={displayMentionText(m.body)} />
                          )}
                        </>
                      )}
                      <div className="mt-0.5 text-[10px] opacity-70">
                        送信 {time(m.created_at)}
                        {m.edited_at && <span className="ml-2">編集済み</span>}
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
                          kind="group"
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
                        <MessageThread kind="group" message={m} myId={me.id} targetId={group.id} />
                      )}
                      {!deleted && m.body.trim() && (
                        <MessageForwarder
                          body={m.body}
                          currentUserId={me.id}
                          sourceKind="group"
                          sourceId={group.id}
                          friends={friends}
                          groups={groups}
                        />
                      )}
                      {isMine &&
                        !deleted &&
                        (receipts.isError ? (
                          <span className="text-xs">既読情報を取得できません</span>
                        ) : (
                          <GroupReadReceipts
                            receipts={reads}
                            unread={otherMembers
                              .filter((r) => !readUsersByMessage.get(m.id)?.has(r.user_id))
                              .map((r) => profiles?.get(r.user_id)?.display_name ?? "メンバー")}
                          />
                        ))}
                    </div>
                  </div>
                  {!isMine && !deleted && (
                    <ReactionPicker side="left" onPick={(e) => reactions.toggle(m.id, e)} />
                  )}
                </div>
              </Fragment>
            );
          })}
          {msgs.length === 0 && (
            <p className="pt-10 text-center text-sm text-muted-foreground">
              グループができました。最初のメッセージを送ってみましょう
            </p>
          )}
          {typingNames.length > 0 && (
            <p role="status" className="flex items-center gap-1 px-2 text-xs text-muted-foreground">
              <span className="inline-flex gap-0.5">
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted-foreground" />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted-foreground [animation-delay:150ms]" />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted-foreground [animation-delay:300ms]" />
              </span>
              {typingNames.length > 2
                ? `${typingNames.slice(0, 2).join("さん、")}さんほか${typingNames.length - 2}人が入力中…`
                : `${typingNames.join("さん、")}さんが入力中…`}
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
        <div className="relative min-w-0 flex-1">
          <TextEditor
            value={text}
            onChange={onType}
            disabled={uploading}
            onSubmit={() => formRef.current?.requestSubmit()}
            onFiles={sendMany}
          />
          {mentionQuery && (
            <div
              className="absolute bottom-full left-0 z-20 mb-2 max-h-48 w-full overflow-y-auto rounded-xl border bg-card p-1 shadow-lg"
              role="listbox"
              aria-label="メンションするメンバー"
            >
              {mentionSuggestions.length ? (
                mentionSuggestions.map((person) => (
                  <button
                    key={person.id}
                    type="button"
                    role="option"
                    aria-selected="false"
                    className="w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-muted"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() =>
                      setText((value) =>
                        insertMentionAtQuery(
                          value,
                          encodeMention(person.id, person.name),
                          mentionQuery.start,
                        ),
                      )
                    }
                  >
                    @{person.name}
                  </button>
                ))
              ) : (
                <p className="px-3 py-2 text-xs text-muted-foreground">
                  該当するメンバーはいません
                </p>
              )}
            </div>
          )}
        </div>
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

/** Group roster: everyone in the group, with a button to send a friend request to members you aren't friends with yet. */
function GroupRosterDialog({
  me,
  group,
  friends,
  memberIds,
  profiles,
}: {
  me: Profile;
  group: Group;
  friends: Profile[];
  memberIds: string[];
  profiles: Map<string, Profile> | undefined;
}) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const pending = useQuery({
    queryKey: ["requests", "pending-ids", me.id],
    enabled: open,
    queryFn: async () => {
      const { data } = await supabase
        .from("friend_requests")
        .select("sender_id, receiver_id")
        .eq("status", "pending");
      const out = new Map<string, "sent" | "received">();
      for (const r of data ?? [])
        out.set(
          r.sender_id === me.id ? r.receiver_id : r.sender_id,
          r.sender_id === me.id ? "sent" : "received",
        );
      return out;
    },
  });
  const friendIds = new Set(friends.map((f) => f.id));
  const sorted = [...memberIds].sort((a, b) =>
    a === me.id
      ? -1
      : b === me.id
        ? 1
        : (profiles?.get(a)?.display_name ?? "").localeCompare(
            profiles?.get(b)?.display_name ?? "",
            "ja",
          ),
  );

  async function request(id: string) {
    const { data, error } = await supabase.rpc("send_friend_request_to_member", { target: id });
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(data === "accepted" ? "フレンドになりました！" : "フレンド申請を送りました");
    if (data === "sent") notifyEvent({ data: { kind: "friend_request" } }).catch(() => {});
    qc.invalidateQueries({ queryKey: ["requests"] });
    qc.invalidateQueries({ queryKey: ["friends"] });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="icon" variant="ghost" aria-label="グループ名簿">
          <BookUser className="h-4 w-4" />
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>グループ名簿</DialogTitle>
          <DialogDescription>
            「{group.name}」のメンバー（{memberIds.length}
            人）。まだフレンドでない人に申請を送れます。
          </DialogDescription>
        </DialogHeader>
        <ul className="space-y-1">
          {sorted.map((id) => {
            const p = profiles?.get(id);
            const state =
              id === me.id
                ? "me"
                : friendIds.has(id)
                  ? "friend"
                  : (pending.data?.get(id) ?? "none");
            return (
              <li key={id} className="flex items-center gap-3 rounded-2xl p-2 hover:bg-muted">
                <UserAvatar
                  userId={id}
                  name={p?.display_name ?? "?"}
                  path={p?.avatar_path}
                  className="h-9 w-9"
                />
                <span className="mr-auto font-bold">{p?.display_name ?? "メンバー"}</span>
                {state === "me" && <span className="text-xs text-muted-foreground">自分</span>}
                {state === "friend" && (
                  <span className="flex items-center gap-1 text-xs text-muted-foreground">
                    <Check className="h-3.5 w-3.5" />
                    フレンド
                  </span>
                )}
                {state === "sent" && (
                  <span className="text-xs text-muted-foreground">申請済み</span>
                )}
                {state === "received" && (
                  <Button size="sm" onClick={() => request(id)}>
                    <Check className="h-4 w-4" />
                    承認
                  </Button>
                )}
                {state === "none" && (
                  <Button size="sm" variant="secondary" onClick={() => request(id)}>
                    <UserPlus className="h-4 w-4" />
                    申請
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

function GroupInfoDialog({
  me,
  group,
  friends,
  memberIds,
  profiles,
  onLeft,
}: {
  me: Profile;
  group: Group;
  friends: Profile[];
  memberIds: string[];
  profiles: Map<string, Profile> | undefined;
  onLeft: () => void;
}) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(group.name);
  const [picked, setPicked] = useState<string[]>([]);
  const isAdmin = group.created_by === me.id;
  const pending = useQuery({
    queryKey: ["group-invites-pending", group.id, me.id],
    enabled: open && isAdmin,
    queryFn: () => getGroupPendingInvites(group.id),
  });
  const joinRequests = useQuery({
    queryKey: ["group-join-requests", group.id],
    enabled: open && isAdmin,
    queryFn: () => getGroupJoinRequests(group.id),
  });
  const pendingIds = new Set((pending.data ?? []).map((i) => i.invitee_id));
  const addable = friends.filter((f) => !memberIds.includes(f.id) && !pendingIds.has(f.id));
  useEffect(() => {
    if (open) {
      setName(group.name);
      setPicked([]);
    }
  }, [open, group.name]);

  async function rename() {
    const { error } = await supabase.rpc("rename_group", { g: group.id, _name: name });
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("グループ名を変えました");
    qc.invalidateQueries({ queryKey: ["groups"] });
  }
  async function add() {
    try {
      const n = await inviteGroupMembers(group.id, picked);
      toast.success(
        n > 0
          ? `${n}人に招待を送りました。相手が「参加する」を押すとグループに入ります`
          : "選んだ人はすでに招待済みです",
      );
      setPicked([]);
      qc.invalidateQueries({ queryKey: ["group-invites-pending", group.id] });
      qc.invalidateQueries({ queryKey: ["group-members", group.id] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "招待できませんでした");
    }
  }
  async function cancelInvite(id: string) {
    try {
      await cancelGroupInvite(id);
      toast("招待を取り消しました");
      qc.invalidateQueries({ queryKey: ["group-invites-pending", group.id] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "取り消せませんでした");
    }
  }
  async function respondJoinRequest(id: string, accept: boolean) {
    try {
      await respondGroupJoinRequest(id, accept);
      toast(accept ? "参加申請を承認しました" : "参加申請を拒否しました");
      qc.invalidateQueries({ queryKey: ["group-join-requests", group.id] });
      qc.invalidateQueries({ queryKey: ["group-members", group.id] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "参加申請を処理できませんでした");
    }
  }
  async function kick(id: string, displayName: string) {
    if (!confirm(`「${displayName}」をグループからキックしますか？`)) return;
    try {
      await kickGroupMember(group.id, id);
      toast(`${displayName}さんをグループから外しました`);
      qc.invalidateQueries({ queryKey: ["group-members", group.id] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "キックできませんでした");
    }
  }
  async function leave() {
    if (!confirm(`「${group.name}」から退出しますか？`)) return;
    const { error } = await supabase.rpc("leave_group", { g: group.id });
    if (error) {
      toast.error("退出できませんでした");
      return;
    }
    toast("グループから退出しました");
    setOpen(false);
    qc.invalidateQueries({ queryKey: ["groups"] });
    qc.invalidateQueries({ queryKey: ["group-unread"] });
    onLeft();
  }

  async function copyGroupCode() {
    if (!group.group_code) return;
    try {
      await navigator.clipboard.writeText(group.group_code);
      toast.success("グループコードをコピーしました");
    } catch {
      const input = document.createElement("textarea");
      input.value = group.group_code;
      input.style.position = "fixed";
      input.style.opacity = "0";
      document.body.appendChild(input);
      input.select();
      const copied = document.execCommand("copy");
      input.remove();
      if (copied) toast.success("グループコードをコピーしました");
      else toast.error("コピーできませんでした。コードを選択してコピーしてください");
    }
  }

  async function shareGroupCode() {
    if (!group.group_code) return;
    const text = `${group.name}への参加コード：${group.group_code}\nそらトークで「グループコードで参加」から申請してください。`;
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title: `${group.name}のグループコード`, text });
      } catch (error) {
        if (!(error instanceof DOMException && error.name === "AbortError"))
          toast.error("共有できませんでした");
      }
    } else {
      await copyGroupCode();
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="icon" variant="ghost" aria-label="グループの設定とメンバー">
          <UsersRound className="h-4 w-4" />
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>グループの設定</DialogTitle>
          <DialogDescription>
            名前の変更、メンバーの招待、参加申請の承認、退出ができます。
          </DialogDescription>
        </DialogHeader>
        <div className="rounded-xl bg-muted p-3 text-sm">
          <p className="text-xs text-muted-foreground">参加用グループコード（15桁英数字）</p>
          {group.group_code ? (
            <>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <code className="select-all rounded-lg bg-background px-3 py-2 font-mono text-base font-bold tracking-widest">
                  {group.group_code}
                </code>
                <Button type="button" size="sm" variant="outline" onClick={copyGroupCode}>
                  <Copy className="mr-1 h-4 w-4" />
                  コピー
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={shareGroupCode}>
                  <Share2 className="mr-1 h-4 w-4" />
                  共有
                </Button>
              </div>
              <div className="mt-3 flex flex-col items-center gap-2 rounded-lg bg-background p-3 sm:flex-row">
                <QRCodeSVG value={group.group_code} size={136} level="M" includeMargin />
                <p className="text-xs text-muted-foreground">
                  参加する人は「コードで参加」→「QR読取」で読み取れます。申請後、作成者が承認すると参加できます。
                </p>
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                {isAdmin ? "あなたは作成者・管理者です。" : "作成者が参加申請を承認します。"}
              </p>
            </>
          ) : (
            <p className="mt-1 text-xs text-muted-foreground">
              この既存グループには参加コードがまだありません。通常のメンバー招待は引き続き使えます。
            </p>
          )}
        </div>
        <div className="flex gap-2">
          <Input
            value={name}
            maxLength={30}
            onChange={(e) => setName(e.target.value)}
            aria-label="グループ名"
          />
          <Button
            variant="secondary"
            disabled={!name.trim() || name.trim() === group.name}
            onClick={rename}
          >
            <Pencil className="h-4 w-4" />
            変更
          </Button>
        </div>
        <div>
          <h3 className="mb-1 text-sm font-bold">メンバー（{memberIds.length}人）</h3>
          <ul className="max-h-48 space-y-1 overflow-y-auto">
            {memberIds.map((id) => {
              const p = profiles?.get(id);
              return (
                <li key={id} className="flex items-center gap-2 rounded-xl p-1.5">
                  <UserAvatar
                    userId={id}
                    name={p?.display_name ?? "?"}
                    path={p?.avatar_path}
                    className="h-7 w-7 text-xs"
                  />
                  <span className="text-sm">
                    {p?.display_name ?? "メンバー"}
                    {id === me.id && (
                      <span className="ml-1 text-xs text-muted-foreground">（自分）</span>
                    )}
                  </span>
                  {isAdmin && id !== me.id && (
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={`${p?.display_name ?? "メンバー"}さんをキック`}
                      onClick={() => kick(id, p?.display_name ?? "メンバー")}
                    >
                      <X className="h-4 w-4 text-destructive" />
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
        {isAdmin && !!pending.data?.length && (
          <div>
            <h3 className="mb-1 text-sm font-bold">招待中（返事待ち）</h3>
            <ul className="max-h-40 space-y-1 overflow-y-auto">
              {pending.data.map((inv) => (
                <li
                  key={inv.invite_id}
                  className="flex items-center gap-2 rounded-xl bg-muted p-1.5"
                >
                  <UserAvatar
                    userId={inv.invitee_id}
                    name={inv.invitee_name}
                    path={inv.invitee_avatar}
                    className="h-7 w-7 text-xs"
                  />
                  <span className="mr-auto min-w-0 truncate text-sm">
                    {inv.invitee_name}
                    <span className="ml-1 text-xs text-muted-foreground">招待中</span>
                  </span>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`${inv.invitee_name}さんの招待を取り消す`}
                    onClick={() => cancelInvite(inv.invite_id)}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {isAdmin && !!joinRequests.data?.length && (
          <div>
            <h3 className="mb-1 text-sm font-bold">コードからの参加申請</h3>
            <ul className="max-h-40 space-y-1 overflow-y-auto">
              {joinRequests.data.map((request) => (
                <li
                  key={request.request_id}
                  className="flex items-center gap-2 rounded-xl bg-muted p-1.5"
                >
                  <UserAvatar
                    userId={request.requester_id}
                    name={request.requester_name}
                    path={request.requester_avatar}
                    className="h-7 w-7 text-xs"
                  />
                  <span className="mr-auto min-w-0 truncate text-sm">{request.requester_name}</span>
                  <Button size="sm" onClick={() => respondJoinRequest(request.request_id, true)}>
                    承認
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => respondJoinRequest(request.request_id, false)}
                  >
                    拒否
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {isAdmin && (
          <div>
            <h3 className="mb-1 text-sm font-bold">フレンドを招待</h3>
            <p className="mb-2 text-xs text-muted-foreground">
              招待された人は、アプリを開いたときに「参加しますか？」と表示されます。
            </p>
            <FriendPicker friends={addable} picked={picked} setPicked={setPicked} />
            {addable.length > 0 && (
              <Button className="mt-2 w-full" disabled={!picked.length} onClick={add}>
                {picked.length}人を招待
              </Button>
            )}
          </div>
        )}
        <Button variant="ghost" className="text-destructive" onClick={leave}>
          <LogOut className="h-4 w-4" />
          グループから退出
        </Button>
      </DialogContent>
    </Dialog>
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
