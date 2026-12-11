import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useServerFn } from "@tanstack/react-start";
import { deliverDueScheduled } from "@/lib/scheduled.functions";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useRouteContext } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { MessageCircle, Users, Cloud, Paperclip, Radio, Settings } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  getFriends,
  getUnread,
  getNotifSettings,
  getMutes,
  getGroups,
  getGroupUnread,
  chatState,
  PENDING_CODE_KEY,
  DEFAULT_NOTIF,
  type NotifSettings,
} from "@/lib/data";
import { notifyEvent } from "@/lib/notify.functions";
import { setOnline, watchOnline } from "@/lib/presence";
import { setUnreadBadge } from "@/lib/app-badge";
import { NotificationPrompt } from "@/components/NotificationPrompt";
import { GroupInvitePrompt } from "@/components/GroupInvitePrompt";
import { UpdateNotice } from "@/components/UpdateNotice";
import { AppUpdateWatcher } from "@/components/AppUpdateWatcher";
import { NetworkStatus } from "@/components/NetworkStatus";
import { AuthSessionMonitor } from "@/components/AuthSessionMonitor";
import { FirstRunGuide } from "@/components/FirstRunGuide";
import { chime, playChatSound, unlockAudioOnFirstGesture } from "@/lib/sound";
import {
  addNotificationHistory,
  clearNotificationHistory,
  getNotificationHistory,
} from "@/lib/notification-history";
import { getQuietHours, isQuietHoursNow } from "@/lib/quiet-hours";
import { clearPendingFriendCodeAfterSuccess } from "@/lib/pending-friend-code";
import {
  isGroupMessageUnread,
  newestCursor,
  readNotifiedCursor,
  writeNotifiedCursor,
} from "@/lib/push-catchup";
import { getPushState } from "@/lib/push-client";
import { createQueryRefresh } from "@/lib/query-refresh";
import { createRealtimeReconnectHandler } from "@/lib/realtime-recovery";
import {
  foregroundNotificationHistoryId,
  parseForegroundMessagePush,
  type ForegroundMessagePush,
} from "@/lib/push-foreground";
import {
  CHAT_CONVERSATION_EVENT,
  CHAT_FOCUS_EVENT,
  isChatConversationActive,
  isChatFocusActive,
} from "@/lib/chat-layout-preferences";
import {
  listDeviceUnread,
  subscribeToDeviceUnread,
  type DeviceUnreadConversation,
} from "@/lib/device-unread";
import { useUiPreferences } from "@/lib/ui-preferences";

function ring(): () => void {
  try {
    const ctx = new AudioContext();
    let stopped = false;
    [0, 0.35].forEach((d) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = 880;
      g.gain.setValueAtTime(0.15, ctx.currentTime + d);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + d + 0.3);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + d);
      o.stop(ctx.currentTime + d + 0.3);
    });
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      navigator.vibrate(300);
    }
    const stop = () => {
      if (stopped) return;
      stopped = true;
      ctx.close().catch(() => {});
    };
    return stop;
  } catch {
    return () => {};
  }
}

/** While the app stays open in front, the last-online time is refreshed this often. */
const LAST_SEEN_BEAT_MS = 5 * 60 * 1000;

type DirectMessageNotice = {
  id: string;
  sender_id: string;
  body: string;
  file_type: string | null;
};

type GroupMessageNotice = DirectMessageNotice & { group_id: string };

function isNotificationQuiet(userId: string, settings: NotifSettings) {
  return (
    isQuietHoursNow(getQuietHours(userId)) ||
    isQuietHoursNow(
      {
        enabled: settings.quiet_hours_enabled,
        start: settings.quiet_hours_start,
        end: settings.quiet_hours_end,
        days: settings.quiet_hours_days,
      },
      new Date(),
      settings.quiet_hours_timezone,
    )
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { userId } = useRouteContext({ from: "/_authenticated" });
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { language, easyMode } = useUiPreferences();
  // Until a screen has a dedicated resource, every non-Japanese locale uses
  // the existing English fallback instead of mixing an unknown locale with Japanese.
  const english = language !== "ja";
  const [chatFocusActive, setChatFocusActiveState] = useState(false);
  const [chatConversationActive, setChatConversationActiveState] = useState(false);
  useEffect(() => {
    const sync = () => setChatFocusActiveState(isChatFocusActive());
    sync();
    window.addEventListener(CHAT_FOCUS_EVENT, sync);
    return () => window.removeEventListener(CHAT_FOCUS_EVENT, sync);
  }, []);
  useEffect(() => {
    const sync = () => setChatConversationActiveState(isChatConversationActive());
    sync();
    window.addEventListener(CHAT_CONVERSATION_EVENT, sync);
    return () => window.removeEventListener(CHAT_CONVERSATION_EVENT, sync);
  }, []);
  useEffect(() => {
    document.documentElement.lang = language;
    if (easyMode) document.documentElement.dataset["easyMode"] = "true";
    else delete document.documentElement.dataset["easyMode"];
  }, [language, easyMode]);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      const editable = !!target?.closest("input, textarea, select, [contenteditable='true']");
      const inDialog = !!target?.closest("[role='dialog']");
      const destinations: Record<
        string,
        "/friends" | "/chats" | "/online" | "/attachments" | "/settings"
      > = {
        "1": "/friends",
        "2": "/chats",
        "3": "/online",
        "4": "/attachments",
        "5": "/settings",
      };
      if (event.altKey && !event.ctrlKey && !event.metaKey && !editable && !inDialog) {
        const destination = destinations[event.key];
        if (destination) {
          event.preventDefault();
          void navigate({ to: destination });
          return;
        }
      }
      if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === "f") {
        const search = document.querySelector<HTMLButtonElement>(
          'button[aria-label="トーク内を検索"]',
        );
        if (search) {
          event.preventDefault();
          search.click();
          return;
        }
      }
      if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
        const form =
          target?.closest<HTMLFormElement>("form[data-chat-composer]") ??
          document.querySelector<HTMLFormElement>("form[data-chat-composer]");
        if (form) {
          event.preventDefault();
          form.requestSubmit();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [navigate]);
  const settingsQuery = useQuery({
    queryKey: ["notif-settings", userId],
    queryFn: () => getNotifSettings(userId),
  });
  const mutesQuery = useQuery({ queryKey: ["mutes", userId], queryFn: getMutes });
  const groupsQuery = useQuery({
    queryKey: ["groups", userId],
    queryFn: () => getGroups(userId),
  });
  const settings = settingsQuery.data;
  const mutes = mutesQuery.data;
  const groups = groupsQuery.data;
  const [deviceUnread, setDeviceUnread] = useState<DeviceUnreadConversation[]>(() =>
    listDeviceUnread(userId),
  );
  useEffect(() => {
    const refresh = () => setDeviceUnread(listDeviceUnread(userId));
    refresh();
    return subscribeToDeviceUnread(refresh);
  }, [userId]);
  const prefs = useRef({
    s: DEFAULT_NOTIF,
    muted: new Set<string>(),
    groups: new Map<string, { name: string; muted: boolean }>(),
    settingsReady: false,
    mutesReady: false,
    groupsReady: false,
  });
  const notificationPrefs = useMemo(
    () => ({
      s: settings ?? DEFAULT_NOTIF,
      muted: new Set(mutes ?? []),
      groups: new Map((groups ?? []).map((g) => [g.id, { name: g.name, muted: g.muted }])),
      settingsReady: settingsQuery.isSuccess,
      mutesReady: mutesQuery.isSuccess,
      groupsReady: groupsQuery.isSuccess,
    }),
    [groups, groupsQuery.isSuccess, mutes, mutesQuery.isSuccess, settings, settingsQuery.isSuccess],
  );
  prefs.current = notificationPrefs;

  useEffect(() => {
    // Check this device when the app starts, so a removed or stale subscription
    // cannot fail silently until the user happens to open the settings.
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) return;
    if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
    getPushState().catch(() => {});
  }, [userId]);

  const pendingPushMessages = useRef(new Map<string, ForegroundMessagePush>());
  const pendingDirectMessages = useRef(new Map<string, DirectMessageNotice>());
  const pendingGroupMessages = useRef(new Map<string, GroupMessageNotice>());
  const processDirectMessage = useRef<(message: DirectMessageNotice) => void>(() => {});
  const processGroupMessage = useRef<(message: GroupMessageNotice) => void>(() => {});
  const handleForegroundPush = useRef<(payload: ForegroundMessagePush) => boolean>(() => false);
  handleForegroundPush.current = (payload) => {
    const historyId = foregroundNotificationHistoryId(payload);
    if (getNotificationHistory(userId).some((item) => item.id === historyId)) return true;
    if (
      pendingDirectMessages.current.has(payload.id) ||
      pendingGroupMessages.current.has(payload.id) ||
      pendingPushMessages.current.has(historyId)
    )
      return true;

    const { s, muted, groups: knownGroups, settingsReady, mutesReady, groupsReady } = prefs.current;
    const group = payload.kind === "group_message" ? knownGroups.get(payload.groupId!) : undefined;
    if (!settingsReady || !mutesReady || (payload.kind === "group_message" && !groupsReady)) {
      if (
        settingsQuery.isError ||
        mutesQuery.isError ||
        (payload.kind === "group_message" && groupsQuery.isError)
      )
        return false;
      pendingPushMessages.current.set(historyId, payload);
      return true;
    }
    if (
      !s.messages ||
      isNotificationQuiet(userId, s) ||
      muted.has(payload.senderId) ||
      (payload.kind === "group_message" && (!group || group.muted)) ||
      (payload.kind === "message" && chatState.openFriendId === payload.senderId) ||
      (payload.kind === "group_message" && chatState.openGroupId === payload.groupId)
    )
      return true;

    addNotificationHistory(userId, {
      id: historyId,
      kind: payload.kind,
      title: payload.title,
      body: payload.body,
      url: payload.url,
    });
    if (s.ringtone)
      playChatSound(
        userId,
        payload.kind === "message" ? `friend:${payload.senderId}` : `group:${payload.groupId}`,
      );
    toast(`${payload.title}: ${payload.body}`, {
      action: {
        label: "開く",
        onClick: () =>
          payload.kind === "message"
            ? navigate({ to: "/chats", search: { with: payload.senderId } })
            : navigate({ to: "/chats", search: { group: payload.groupId } }),
      },
    });
    return true;
  };

  useEffect(() => {
    if (!settingsQuery.isSuccess || !mutesQuery.isSuccess) return;
    for (const [id, payload] of pendingPushMessages.current) {
      if (payload.kind === "group_message" && !groupsQuery.isSuccess) continue;
      pendingPushMessages.current.delete(id);
      handleForegroundPush.current(payload);
    }
    for (const [id, message] of pendingDirectMessages.current) {
      pendingDirectMessages.current.delete(id);
      processDirectMessage.current(message);
    }
    if (groupsQuery.isSuccess) {
      for (const [id, message] of pendingGroupMessages.current) {
        pendingGroupMessages.current.delete(id);
        processGroupMessage.current(message);
      }
    }
  }, [groupsQuery.isSuccess, mutesQuery.isSuccess, settingsQuery.isSuccess]);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type !== "soratalk:push") return;
      const tag = event.data.payload?.tag;
      if (typeof tag === "string" && tag.startsWith("call-")) {
        event.ports[0]?.postMessage({ handled: true });
        return;
      }
      const payload = parseForegroundMessagePush(event.data.payload);
      const handled = payload ? handleForegroundPush.current(payload) : false;
      event.ports[0]?.postMessage({ handled });
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, []);

  useEffect(() => {
    if (!settingsQuery.isSuccess) return;
    const marker = `soratalk:notification-history-private:${encodeURIComponent(userId)}`;
    try {
      if (settingsQuery.data.hide_content) {
        if (localStorage.getItem(marker) !== "1") clearNotificationHistory(userId);
        localStorage.setItem(marker, "1");
      } else localStorage.removeItem(marker);
    } catch {
      // Notification history is still written with generic text for every new message.
    }
  }, [settingsQuery.data?.hide_content, settingsQuery.isSuccess, userId]);

  useEffect(() => {
    unlockAudioOnFirstGesture();
    const code = localStorage.getItem(PENDING_CODE_KEY);
    if (code) {
      supabase.rpc("send_friend_request", { code }).then(({ data, error }) => {
        clearPendingFriendCodeAfterSuccess(code, !!error);
        if (error) {
          toast.error(error.message);
          return;
        }
        toast.success(
          data === "accepted" ? "フレンドになりました！" : "QRコードからフレンド申請を送りました",
        );
        if (data === "sent") notifyEvent({ data: { kind: "friend_request" } }).catch(() => {});
        qc.invalidateQueries({ queryKey: ["requests"] });
        qc.invalidateQueries({ queryKey: ["friends"] });
      });
    }
  }, [qc]);

  useEffect(() => {
    const refresh = createQueryRefresh(qc);
    const seenInvites = new Set<string>();
    const completedInvites = new Set<string>();
    const ringingStops = new Map<string, () => void>();
    let disposed = false;
    const hasHistory = (id: string) =>
      getNotificationHistory(userId).some((item) => item.id === id);
    const processDirect = async (m: DirectMessageNotice) => {
      if (disposed) return;
      const { s: st, muted, settingsReady, mutesReady } = prefs.current;
      if (!settingsReady || !mutesReady) {
        pendingDirectMessages.current.set(m.id, m);
        return;
      }
      const historyId = `message:${m.id}`;
      if (
        hasHistory(historyId) ||
        !st.messages ||
        isNotificationQuiet(userId, st) ||
        muted.has(m.sender_id) ||
        chatState.openFriendId === m.sender_id
      )
        return;
      const { data: who } = await supabase
        .from("profiles")
        .select("display_name")
        .eq("id", m.sender_id)
        .maybeSingle();
      if (disposed || hasHistory(historyId)) return;
      const preview = m.body
        ? m.body.length > 60
          ? `${m.body.slice(0, 60)}…`
          : m.body
        : m.file_type?.startsWith("image/")
          ? "写真"
          : m.file_type?.startsWith("video/")
            ? "動画"
            : "ファイル";
      const hidden = st.hide_content;
      addNotificationHistory(userId, {
        id: historyId,
        kind: "message",
        title: hidden ? "新しいメッセージ" : (who?.display_name ?? "フレンド"),
        body: hidden ? "メッセージが届きました" : preview,
        url: `/chats?with=${m.sender_id}`,
      });
      if (st.ringtone) playChatSound(userId, `friend:${m.sender_id}`);
      toast(hidden ? "メッセージが届きました" : `${who?.display_name ?? "フレンド"}: ${preview}`, {
        action: {
          label: "開く",
          onClick: () => navigate({ to: "/chats", search: { with: m.sender_id } }),
        },
      });
    };
    const processGroup = async (m: GroupMessageNotice) => {
      if (disposed || m.sender_id === userId) return;
      const { s: st, muted, groups: gs, settingsReady, mutesReady, groupsReady } = prefs.current;
      if (!settingsReady || !mutesReady || !groupsReady) {
        pendingGroupMessages.current.set(m.id, m);
        return;
      }
      const historyId = `group-message:${m.id}`;
      const g = gs.get(m.group_id);
      if (
        hasHistory(historyId) ||
        !g ||
        !st.messages ||
        isNotificationQuiet(userId, st) ||
        g.muted ||
        muted.has(m.sender_id) ||
        chatState.openGroupId === m.group_id
      )
        return;
      const { data: who } = await supabase
        .from("profiles")
        .select("display_name")
        .eq("id", m.sender_id)
        .maybeSingle();
      if (disposed || hasHistory(historyId)) return;
      const preview = m.body
        ? m.body.length > 60
          ? `${m.body.slice(0, 60)}…`
          : m.body
        : m.file_type?.startsWith("image/")
          ? "写真"
          : m.file_type?.startsWith("video/")
            ? "動画"
            : "ファイル";
      const hidden = st.hide_content;
      addNotificationHistory(userId, {
        id: historyId,
        kind: "group_message",
        title: hidden ? "新しいメッセージ" : `${g.name}｜${who?.display_name ?? "メンバー"}`,
        body: hidden ? "メッセージが届きました" : preview,
        url: `/chats?group=${m.group_id}`,
      });
      if (st.ringtone) playChatSound(userId, `group:${m.group_id}`);
      toast(
        hidden
          ? "メッセージが届きました"
          : `${g.name}｜${who?.display_name ?? "メンバー"}: ${preview}`,
        {
          action: {
            label: "開く",
            onClick: () => navigate({ to: "/chats", search: { group: m.group_id } }),
          },
        },
      );
    };
    processDirectMessage.current = (message) => void processDirect(message);
    processGroupMessage.current = (message) => void processGroup(message);
    const refreshAfterReconnect = () => {
      refresh.invalidate(["unread"]);
      refresh.invalidate(["group-unread"]);
      refresh.invalidate(["friends"]);
      refresh.invalidate(["groups", userId]);
    };
    // A push can be lost while the device sleeps or loses its subscription. On each
    // return, look for unread messages that arrived after the last check and notify
    // them in the app, so a missed push does not hide a message.
    const CATCHUP_LIMIT = 20;
    let catchingUp = false;
    const catchUp = async () => {
      // Two triggers (online and visible) can fire together; one run is enough.
      if (disposed || catchingUp) return;
      catchingUp = true;
      try {
        const since = readNotifiedCursor(userId);
        if (!since) {
          // First run: start now, so an old backlog does not flood the screen.
          writeNotifiedCursor(userId);
          return;
        }
        // Read messages are never announced. Announcements already shown for the same
        // message are skipped by its history entry inside processDirect/processGroup.
        const { data: direct, error: directError } = await supabase
          .from("messages")
          .select("id, sender_id, body, file_type, created_at")
          .eq("receiver_id", userId)
          .is("read_at", null)
          .gt("created_at", since)
          .order("created_at", { ascending: true })
          .limit(CATCHUP_LIMIT);
        if (directError) return;

        const { data: memberships, error: membershipError } = await supabase
          .from("group_members")
          .select("group_id, last_read_at")
          .eq("user_id", userId);
        if (membershipError) return;
        const lastRead = new Map(
          (memberships ?? []).map((membership) => [membership.group_id, membership.last_read_at]),
        );
        const groupIds = [...lastRead.keys()];
        const { data: fetchedGroupMessages, error: groupError } = groupIds.length
          ? await supabase
              .from("group_messages")
              .select("id, group_id, sender_id, body, file_type, created_at")
              .in("group_id", groupIds)
              .neq("sender_id", userId)
              .is("deleted_at", null)
              .gt("created_at", since)
              .order("created_at", { ascending: true })
              .limit(CATCHUP_LIMIT)
          : { data: [], error: null };
        if (groupError) return;
        const groupMessages = (fetchedGroupMessages ?? []).filter((message) =>
          isGroupMessageUnread(message.created_at, lastRead.get(message.group_id) ?? null),
        );
        if (disposed) return;
        for (const message of direct ?? []) await processDirect(message);
        for (const message of groupMessages) await processGroup(message);
        // Move to the newest fetched message, not to "now": a message that arrives
        // during this run stays above the cursor and is handled next time.
        const newest = newestCursor([...(direct ?? []), ...(fetchedGroupMessages ?? [])]);
        writeNotifiedCursor(userId, newest ? new Date(newest) : new Date());
      } finally {
        catchingUp = false;
      }
    };
    const onOnline = () => {
      refreshAfterReconnect();
      void catchUp();
    };
    const onVisibility = () => {
      // Do not move the cursor when leaving: messages that arrive while the tab is
      // hidden would otherwise be skipped on return.
      if (document.visibilityState !== "visible") return;
      refreshAfterReconnect();
      void catchUp();
    };
    const handleStatus = createRealtimeReconnectHandler(refreshAfterReconnect);
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisibility);
    const ch = supabase
      .channel(`invites-${userId}-${Math.random().toString(36).slice(2)}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "notification_settings",
          filter: `user_id=eq.${userId}`,
        },
        () => refresh.invalidate(["notif-settings", userId]),
      )
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "call_invites",
          filter: `user_id=eq.${userId}`,
        },
        async (p) => {
          const inv = p.new as { id: string; call_id: string };
          if (seenInvites.has(inv.id)) return;
          seenInvites.add(inv.id);
          const { data: call } = await supabase
            .from("calls")
            .select("host_id, kind")
            .eq("id", inv.call_id)
            .single();
          if (disposed || completedInvites.has(inv.id)) return;
          const { s: st, muted, settingsReady, mutesReady } = prefs.current;
          if (
            !call ||
            !settingsReady ||
            !mutesReady ||
            !st.calls ||
            isNotificationQuiet(userId, st) ||
            muted.has(call.host_id)
          )
            return;
          const { data: host } = call
            ? await supabase
                .from("profiles")
                .select("display_name")
                .eq("id", call.host_id)
                .maybeSingle()
            : { data: null };
          if (disposed || completedInvites.has(inv.id)) return;
          const toastId = `call:${inv.id}`;
          const stop = st.ringtone ? ring() : () => {};
          const stopInvite = () => {
            stop();
            ringingStops.delete(inv.id);
          };
          ringingStops.set(inv.id, stopInvite);
          addNotificationHistory(userId, {
            id: toastId,
            kind: "call",
            title: `${host?.display_name ?? "フレンド"}から${call?.kind === "audio" ? "音声通話" : "ビデオ通話"}`,
            body: "タップして参加",
            url: `/call/${inv.call_id}`,
          });
          toast(
            `${host?.display_name ?? "フレンド"}から${call?.kind === "audio" ? "音声通話" : "ビデオ通話"}`,
            {
              id: toastId,
              duration: 30000,
              onDismiss: stopInvite,
              onAutoClose: stopInvite,
              action: {
                label: "応答",
                onClick: () => {
                  stopInvite();
                  supabase
                    .from("call_invites")
                    .update({ status: "joined" })
                    .eq("id", inv.id)
                    .then();
                  navigate({ to: "/call/$id", params: { id: inv.call_id } });
                },
              },
              cancel: {
                label: "拒否",
                onClick: () => {
                  stopInvite();
                  supabase
                    .from("call_invites")
                    .update({ status: "rejected" })
                    .eq("id", inv.id)
                    .then();
                },
              },
            },
          );
        },
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "call_invites",
          filter: `user_id=eq.${userId}`,
        },
        (p) => {
          const inv = p.new as { id: string; status: string };
          if (inv.status === "ringing") return;
          completedInvites.add(inv.id);
          ringingStops.get(inv.id)?.();
          toast.dismiss(`call:${inv.id}`);
        },
      )
      .on("postgres_changes", { event: "*", schema: "public", table: "friend_requests" }, (p) => {
        refresh.invalidate(["requests"]);
        refresh.invalidate(["friends"]);
        const r = p.new as { id?: string; receiver_id?: string; status?: string };
        if (
          p.eventType === "INSERT" &&
          r.receiver_id === userId &&
          prefs.current.settingsReady &&
          prefs.current.s.friend_requests &&
          !isNotificationQuiet(userId, prefs.current.s)
        ) {
          if (prefs.current.s.ringtone) chime();
          addNotificationHistory(userId, {
            id: `friend-request:${r.id ?? `${r.receiver_id}:${Date.now()}`}`,
            kind: "friend_request",
            title: "新しいフレンド申請",
            body: "フレンド画面で確認してください",
            url: "/friends",
          });
          toast("新しいフレンド申請が届きました", {
            action: { label: "見る", onClick: () => navigate({ to: "/friends" }) },
          });
        }
      })
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "messages", filter: `receiver_id=eq.${userId}` },
        (p) => {
          refresh.invalidate(["unread"]);
          if (p.eventType !== "INSERT") return;
          const m = p.new as DirectMessageNotice;
          const historyId = `message:${m.id}`;
          if (
            hasHistory(historyId) ||
            pendingPushMessages.current.has(historyId) ||
            pendingDirectMessages.current.has(m.id)
          )
            return;
          const { settingsReady, mutesReady } = prefs.current;
          if (!settingsReady || !mutesReady) {
            pendingDirectMessages.current.set(m.id, m);
            return;
          }
          void processDirect(m);
        },
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "group_messages" },
        (p) => {
          refresh.invalidate(["group-unread"]);
          if (p.eventType !== "INSERT") return;
          const m = p.new as GroupMessageNotice;
          if (m.sender_id === userId) return;
          const historyId = `group-message:${m.id}`;
          if (
            hasHistory(historyId) ||
            pendingPushMessages.current.has(historyId) ||
            pendingGroupMessages.current.has(m.id)
          )
            return;
          const { settingsReady, mutesReady, groupsReady } = prefs.current;
          if (!settingsReady || !mutesReady || !groupsReady) {
            pendingGroupMessages.current.set(m.id, m);
            return;
          }
          void processGroup(m);
        },
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "group_members", filter: `user_id=eq.${userId}` },
        () => {
          refresh.invalidate(["groups"]);
          refresh.invalidate(["group-unread"]);
        },
      )
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "chat_groups" }, () => {
        refresh.invalidate(["groups"]);
      })
      .subscribe(handleStatus);
    return () => {
      disposed = true;
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisibility);
      processDirectMessage.current = () => {};
      processGroupMessage.current = () => {};
      for (const [inviteId, stop] of ringingStops) {
        stop();
        toast.dismiss(`call:${inviteId}`);
      }
      ringingStops.clear();
      refresh.dispose();
      supabase.removeChannel(ch);
    };
  }, [userId, navigate, qc]);

  const deliverScheduled = useServerFn(deliverDueScheduled);
  useEffect(() => {
    // No always-on schedule (keeps the backend free/asleep): open apps deliver due scheduled messages each minute.
    const run = () => {
      if (document.visibilityState === "visible") deliverScheduled().catch(() => {});
    };
    run();
    const t = setInterval(run, 60_000);
    return () => clearInterval(t);
  }, [userId, deliverScheduled]);

  useEffect(() => {
    const ch = supabase.channel("online-users", { config: { presence: { key: userId } } });
    let ready = false;
    const touch = () => {
      supabase.rpc("touch_last_seen").then(() => {});
    }; // .then is what sends the request
    const goOnline = () => {
      if (!ready) return;
      void ch.track({ at: Date.now() });
      touch();
    };
    // Leaving also records the time, so "last sign-in" is the last moment the user was online, not the moment they arrived.
    const goOffline = () => {
      if (!ready) return;
      void ch.untrack();
      touch();
    };
    const beat = setInterval(() => {
      if (ready && document.visibilityState === "visible") touch();
    }, LAST_SEEN_BEAT_MS);
    let refresh: ReturnType<typeof setTimeout> | undefined;
    ch.on("presence", { event: "sync" }, () => {
      setOnline(Object.keys(ch.presenceState()));
      // Someone came or went: reload friends' last-online times shortly after, once their own write has landed.
      clearTimeout(refresh);
      refresh = setTimeout(() => {
        void qc.invalidateQueries({ queryKey: ["friends", "last-sign-in"] });
      }, 1500);
    }).subscribe((status) => {
      if (status === "SUBSCRIBED") {
        ready = true;
        if (document.visibilityState === "visible") goOnline();
      }
    });
    const stop = watchOnline(document, window, goOnline, goOffline);
    return () => {
      stop();
      clearInterval(beat);
      clearTimeout(refresh);
      setOnline([]);
      supabase.removeChannel(ch);
    };
  }, [userId, qc]);

  // The signed-in app is a fixed frame, so lock the page behind it. Public
  // pages (login, landing, reset) are outside this shell and still scroll.
  useEffect(() => {
    document.documentElement.dataset["app"] = "shell";
    return () => {
      delete document.documentElement.dataset["app"];
    };
  }, []);

  // Keyboard: keep the whole app inside the visible area. iPadOS can resize
  // window.innerHeight together with the keyboard, so the comparison base is
  // the tallest viewport seen while no text field is focused, not innerHeight.
  useEffect(() => {
    const vv = window.visualViewport;
    const root = document.documentElement;
    let baseline = Math.round(Math.max(vv?.height ?? 0, window.innerHeight));
    let baselineWidth = window.innerWidth;
    let frame = 0;
    const isTyping = () => {
      const el = document.activeElement as HTMLElement | null;
      if (!el) return false;
      if (el.isContentEditable) return true;
      if (el.tagName !== "TEXTAREA" && el.tagName !== "INPUT") return false;
      return !["button", "submit", "checkbox", "radio", "range", "color", "file", "reset"].includes(
        (el as HTMLInputElement).type,
      );
    };
    const update = () => {
      frame = 0;
      const h = Math.round(vv?.height ?? window.innerHeight);
      const top = Math.round(vv?.offsetTop ?? 0);
      const typing = isTyping();
      // A width change is a window resize or a rotation, not the keyboard:
      // learn the new normal height so a desktop resize cannot look like one.
      if (!typing && window.innerWidth !== baselineWidth) {
        baseline = h;
        baselineWidth = window.innerWidth;
      }
      const open = typing && baseline - h > 120;
      if (!open) baseline = Math.max(baseline, h);
      root.style.setProperty("--app-h", `${h}px`);
      root.style.setProperty("--app-top", `${top}px`);
      root.style.setProperty("--app-visible-center-y", `${top + h / 2}px`);
      if (open) root.dataset["keyboard"] = "open";
      else delete root.dataset["keyboard"];
      if (open) window.scrollTo(0, 0);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    // Rotation changes the normal height; re-learn it once the rotation settles.
    const rotated = () =>
      setTimeout(() => {
        if (!isTyping()) {
          baseline = Math.round(Math.max(vv?.height ?? 0, window.innerHeight));
          baselineWidth = window.innerWidth;
        }
        schedule();
      }, 350);
    update();
    vv?.addEventListener("resize", schedule);
    vv?.addEventListener("scroll", schedule);
    window.addEventListener("resize", schedule);
    window.addEventListener("orientationchange", rotated);
    document.addEventListener("focusin", schedule);
    document.addEventListener("focusout", schedule);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      vv?.removeEventListener("resize", schedule);
      vv?.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("orientationchange", rotated);
      document.removeEventListener("focusin", schedule);
      document.removeEventListener("focusout", schedule);
      root.style.removeProperty("--app-h");
      root.style.removeProperty("--app-top");
      root.style.removeProperty("--app-visible-center-y");
      delete root.dataset["keyboard"];
    };
  }, []);

  const { data: pending = 0 } = useQuery({
    queryKey: ["requests", "pending-count", userId],
    queryFn: async () => {
      const { count } = await supabase
        .from("friend_requests")
        .select("id", { count: "exact", head: true })
        .eq("receiver_id", userId)
        .eq("status", "pending");
      return count ?? 0;
    },
  });

  const { data: unreadMap } = useQuery({
    queryKey: ["unread", userId],
    queryFn: () => getUnread(userId),
  });
  const { data: groupUnreadMap } = useQuery({
    queryKey: ["group-unread", userId],
    queryFn: async () => {
      const options = { queryKey: ["groups", userId], queryFn: () => getGroups(userId) };
      const knownGroups = qc.getQueryState(options.queryKey)?.isInvalidated
        ? await qc.fetchQuery(options)
        : await qc.ensureQueryData(options);
      return getGroupUnread(userId, knownGroups);
    },
  });
  const { data: friendList } = useQuery({
    queryKey: ["friends"],
    queryFn: () => getFriends(userId),
  });
  // Only count chats the user can actually open, so the red dot always clears after reading.
  const friendIds = new Set((friendList ?? []).map((f) => f.id));
  const groupIds = new Set((groups ?? []).map((g) => g.id));
  const serverUnreadTotal = [
    ...Object.entries(unreadMap ?? {})
      .filter(([id]) => friendIds.has(id))
      .map(([, n]) => n),
    ...Object.entries(groupUnreadMap ?? {})
      .filter(([id]) => groupIds.has(id))
      .map(([, n]) => n),
  ].reduce((a, b) => a + b, 0);
  const deviceUnreadTotal = deviceUnread.filter((item) => {
    if (item.conversationType === "friend") {
      return friendIds.has(item.conversationId) && !(unreadMap?.[item.conversationId] ?? 0);
    }
    return groupIds.has(item.conversationId) && !(groupUnreadMap?.[item.conversationId] ?? 0);
  }).length;
  const unreadTotal = serverUnreadTotal + deviceUnreadTotal;

  useEffect(() => {
    setUnreadBadge(unreadTotal);
  }, [unreadTotal]);

  const tab =
    "flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] font-bold text-muted-foreground transition-colors";
  const active = { className: "text-primary" };
  const dot = (n: number, label: string) =>
    n > 0 && (
      <span
        aria-label={label}
        className="absolute -right-2.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold text-destructive-foreground"
      >
        {n > 99 ? "99+" : n}
      </span>
    );
  return (
    <div
      className="fixed inset-x-0 flex flex-col overflow-hidden bg-sky"
      style={{ height: "var(--app-h, 100dvh)", top: "var(--app-top, 0px)" }}
    >
      <AppUpdateWatcher />
      <AuthSessionMonitor />
      <FirstRunGuide userId={userId} />
      <header
        className={`z-10 shrink-0 border-b bg-card/80 backdrop-blur kb:hidden ${chatConversationActive || chatFocusActive ? "hidden" : ""}`}
      >
        <div className="mx-auto flex max-w-screen-2xl items-center px-4 py-2">
          <Link
            to="/chats"
            search={{}}
            className="flex items-center gap-2 text-lg font-extrabold text-primary"
          >
            <Cloud className="h-6 w-6" /> そらトーク
          </Link>
          <div className="ml-auto">
            <UpdateNotice />
          </div>
        </div>
      </header>
      <NetworkStatus />
      <main
        className={`mx-auto flex min-h-0 w-full flex-1 flex-col overflow-y-auto ${chatConversationActive || chatFocusActive ? "max-w-none p-0" : "max-w-screen-2xl p-2 sm:p-3 kb:p-1"}`}
      >
        {children}
      </main>
      <nav
        aria-label={english ? "Main menu" : "メインメニュー"}
        className={`z-20 shrink-0 border-t bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur kb:hidden ${chatConversationActive || chatFocusActive ? "hidden" : ""}`}
      >
        <div className="mx-auto flex max-w-xl">
          <Link to="/friends" className={tab} activeProps={active}>
            <span className="relative">
              <Users className="h-6 w-6" />
              {dot(pending, `未対応の申請 ${pending}件`)}
            </span>
            {english ? "Friends" : "友だち"}
          </Link>
          <Link to="/chats" search={{}} className={tab} activeProps={active}>
            <span className="relative">
              <MessageCircle className="h-6 w-6" />
              {dot(unreadTotal, `未読 ${unreadTotal}件`)}
            </span>
            {english ? "Chats" : "トーク"}
          </Link>
          <Link to="/online" className={tab} activeProps={active}>
            <Radio className="h-6 w-6" />
            {english ? "Online" : "オンライン"}
          </Link>
          <Link to="/attachments" className={tab} activeProps={active}>
            <Paperclip className="h-6 w-6" />
            {english ? "Files" : "添付"}
          </Link>
          <Link to="/settings" className={tab} activeProps={active}>
            <Settings className="h-6 w-6" />
            {english ? "Settings" : "設定"}
          </Link>
        </div>
      </nav>
      <GroupInvitePrompt userId={userId} />
      <NotificationPrompt />
    </div>
  );
}
