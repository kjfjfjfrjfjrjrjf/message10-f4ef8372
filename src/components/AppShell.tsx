import { useEffect, useRef, type ReactNode } from "react";
import { useServerFn } from "@tanstack/react-start";
import { deliverDueScheduled } from "@/lib/scheduled.functions";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useRouteContext } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { MessageCircle, Users, Cloud, Radio, Settings } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { getFriends, getUnread, getNotifSettings, getMutes, getGroups, getGroupUnread, chatState, PENDING_CODE_KEY, DEFAULT_NOTIF } from "@/lib/data";
import { refreshPushSubscription } from "@/lib/push-client";
import { notifyEvent } from "@/lib/notify.functions";
import { setOnline, watchOnline } from "@/lib/presence";
import { setUnreadBadge } from "@/lib/app-badge";
import { NotificationPrompt } from "@/components/NotificationPrompt";
import { GroupInvitePrompt } from "@/components/GroupInvitePrompt";
import { chime, unlockAudioOnFirstGesture } from "@/lib/sound";

function ring(): () => void {
  try {
    const ctx = new AudioContext();
    let stopped = false;
    const beep = () => {
      if (stopped) return;
      [0, 0.35].forEach((d) => {
        const o = ctx.createOscillator(); const g = ctx.createGain();
        o.frequency.value = 880; g.gain.setValueAtTime(0.15, ctx.currentTime + d); g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + d + 0.3);
        o.connect(g).connect(ctx.destination); o.start(ctx.currentTime + d); o.stop(ctx.currentTime + d + 0.3);
      });
    };
    beep();
    const t = setInterval(beep, 2000);
    const auto = setTimeout(() => stop(), 30000);
    const stop = () => { if (stopped) return; stopped = true; clearInterval(t); clearTimeout(auto); ctx.close().catch(() => {}); };
    return stop;
  } catch { return () => {}; }
}

/** While the app stays open in front, the last-online time is refreshed this often. */
const LAST_SEEN_BEAT_MS = 5 * 60 * 1000;

export function AppShell({ children }: { children: ReactNode }) {
  const { userId } = useRouteContext({ from: "/_authenticated" });
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data: settings } = useQuery({ queryKey: ["notif-settings", userId], queryFn: () => getNotifSettings(userId) });
  const { data: mutes } = useQuery({ queryKey: ["mutes"], queryFn: getMutes });
  const { data: groups } = useQuery({ queryKey: ["groups", userId], queryFn: () => getGroups(userId) });
  const prefs = useRef({ s: DEFAULT_NOTIF, muted: new Set<string>(), groups: new Map<string, { name: string; muted: boolean }>() });
  prefs.current = { s: settings ?? DEFAULT_NOTIF, muted: new Set(mutes ?? []), groups: new Map((groups ?? []).map((g) => [g.id, { name: g.name, muted: g.muted }])) };

  useEffect(() => {
    refreshPushSubscription();
    unlockAudioOnFirstGesture();
    const code = localStorage.getItem(PENDING_CODE_KEY);
    if (code) {
      localStorage.removeItem(PENDING_CODE_KEY);
      supabase.rpc("send_friend_request", { code }).then(({ data, error }) => {
        if (error) { toast.error(error.message); return; }
        toast.success(data === "accepted" ? "フレンドになりました！" : "QRコードからフレンド申請を送りました");
        if (data === "sent") notifyEvent({ data: { kind: "friend_request" } }).catch(() => {});
        qc.invalidateQueries({ queryKey: ["requests"] }); qc.invalidateQueries({ queryKey: ["friends"] });
      });
    }
  }, [qc]);

  useEffect(() => {
    const ch = supabase
      .channel(`invites-${userId}-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "call_invites", filter: `user_id=eq.${userId}` }, async (p) => {
        const inv = p.new as { id: string; call_id: string };
        const { data: call } = await supabase.from("calls").select("host_id, kind").eq("id", inv.call_id).single();
        const { s: st, muted } = prefs.current;
        if (!st.calls || (call && muted.has(call.host_id))) return;
        const { data: host } = call ? await supabase.from("profiles").select("display_name").eq("id", call.host_id).maybeSingle() : { data: null };
        const stop = st.ringtone ? ring() : () => {};
        toast(`${host?.display_name ?? "フレンド"}から${call?.kind === "audio" ? "音声通話" : "ビデオ通話"}`, {
          duration: 30000,
          onDismiss: stop, onAutoClose: stop,
          action: { label: "応答", onClick: () => { stop(); supabase.from("call_invites").update({ status: "joined" }).eq("id", inv.id).then(); navigate({ to: "/call/$id", params: { id: inv.call_id } }); } },
          cancel: { label: "拒否", onClick: () => { stop(); supabase.from("call_invites").update({ status: "rejected" }).eq("id", inv.id).then(); } },
        });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "friend_requests" }, (p) => {
        qc.invalidateQueries({ queryKey: ["requests"] });
        qc.invalidateQueries({ queryKey: ["friends"] });
        const r = p.new as { receiver_id?: string; status?: string };
        if (p.eventType === "INSERT" && r.receiver_id === userId && prefs.current.s.friend_requests) { if (prefs.current.s.ringtone) chime(); toast("新しいフレンド申請が届きました", { action: { label: "見る", onClick: () => navigate({ to: "/friends" }) } }); }
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "messages", filter: `receiver_id=eq.${userId}` }, async (p) => {
        qc.invalidateQueries({ queryKey: ["unread"] });
        if (p.eventType !== "INSERT") return;
        const m = p.new as { sender_id: string; body: string; file_type: string | null };
        const { s: st, muted } = prefs.current;
        if (!st.messages || muted.has(m.sender_id) || chatState.openFriendId === m.sender_id) return;
        const { data: who } = await supabase.from("profiles").select("display_name").eq("id", m.sender_id).maybeSingle();
        const preview = m.body ? (m.body.length > 60 ? `${m.body.slice(0, 60)}…` : m.body) : m.file_type?.startsWith("image/") ? "写真" : m.file_type?.startsWith("video/") ? "動画" : "ファイル";
        if (st.ringtone) chime();
        toast(`${who?.display_name ?? "フレンド"}: ${preview}`, { action: { label: "開く", onClick: () => navigate({ to: "/chats", search: { with: m.sender_id } }) } });
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "group_messages" }, async (p) => {
        qc.invalidateQueries({ queryKey: ["group-unread"] });
        const m = p.new as { group_id: string; sender_id: string; body: string; file_type: string | null };
        if (m.sender_id === userId) return;
        const { s: st, muted, groups: gs } = prefs.current;
        const g = gs.get(m.group_id);
        if (!st.messages || g?.muted || muted.has(m.sender_id) || chatState.openGroupId === m.group_id) return;
        const { data: who } = await supabase.from("profiles").select("display_name").eq("id", m.sender_id).maybeSingle();
        const preview = m.body ? (m.body.length > 60 ? `${m.body.slice(0, 60)}…` : m.body) : m.file_type?.startsWith("image/") ? "写真" : m.file_type?.startsWith("video/") ? "動画" : "ファイル";
        if (st.ringtone) chime();
        toast(`${g?.name ?? "グループ"}｜${who?.display_name ?? "メンバー"}: ${preview}`, { action: { label: "開く", onClick: () => navigate({ to: "/chats", search: { group: m.group_id } }) } });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "group_members", filter: `user_id=eq.${userId}` }, () => {
        qc.invalidateQueries({ queryKey: ["groups"] });
        qc.invalidateQueries({ queryKey: ["group-unread"] });
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "chat_groups" }, () => {
        qc.invalidateQueries({ queryKey: ["groups"] });
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [userId, navigate, qc]);

  const deliverScheduled = useServerFn(deliverDueScheduled);
  useEffect(() => {
    // No always-on schedule (keeps the backend free/asleep): open apps deliver due scheduled messages each minute.
    const run = () => { if (document.visibilityState === "visible") deliverScheduled().catch(() => {}); };
    run();
    const t = setInterval(run, 60_000);
    return () => clearInterval(t);
  }, [userId, deliverScheduled]);

  useEffect(() => {
    const ch = supabase.channel("online-users", { config: { presence: { key: userId } } });
    let ready = false;
    const touch = () => { supabase.rpc("touch_last_seen").then(() => {}); };  // .then is what sends the request
    const goOnline = () => { if (!ready) return; void ch.track({ at: Date.now() }); touch(); };
    // Leaving also records the time, so "last sign-in" is the last moment the user was online, not the moment they arrived.
    const goOffline = () => { if (!ready) return; void ch.untrack(); touch(); };
    const beat = setInterval(() => { if (ready && document.visibilityState === "visible") touch(); }, LAST_SEEN_BEAT_MS);
    let refresh: ReturnType<typeof setTimeout> | undefined;
    ch.on("presence", { event: "sync" }, () => {
      setOnline(Object.keys(ch.presenceState()));
      // Someone came or went: reload friends' last-online times shortly after, once their own write has landed.
      clearTimeout(refresh);
      refresh = setTimeout(() => { void qc.invalidateQueries({ queryKey: ["friends", "last-sign-in"] }); }, 1500);
    })
      .subscribe((status) => { if (status === "SUBSCRIBED") { ready = true; if (document.visibilityState === "visible") goOnline(); } });
    const stop = watchOnline(document, window, goOnline, goOffline);
    return () => { stop(); clearInterval(beat); clearTimeout(refresh); setOnline([]); supabase.removeChannel(ch); };
  }, [userId, qc]);

  // Keyboard: follow the visible screen height so the message box stays above the keyboard.
  useEffect(() => {
    const vv = window.visualViewport;
    const root = document.documentElement;
    const update = () => {
      const h = vv?.height ?? window.innerHeight;
      root.style.setProperty("--app-h", `${h}px`);
      const typing = document.activeElement instanceof HTMLTextAreaElement || document.activeElement instanceof HTMLInputElement;
      const open = typing && window.innerHeight - h > 120;
      if (open) root.dataset["keyboard"] = "open"; else delete root.dataset["keyboard"];
      if (open) window.scrollTo(0, 0);
    };
    update();
    vv?.addEventListener("resize", update); window.addEventListener("resize", update);
    document.addEventListener("focusin", update); const later = () => setTimeout(update, 100); document.addEventListener("focusout", later);
    return () => { vv?.removeEventListener("resize", update); window.removeEventListener("resize", update); document.removeEventListener("focusin", update); document.removeEventListener("focusout", later); root.style.removeProperty("--app-h"); delete root.dataset["keyboard"]; };
  }, []);

  const { data: pending = 0 } = useQuery({
    queryKey: ["requests", "pending-count", userId],
    queryFn: async () => {
      const { count } = await supabase.from("friend_requests").select("id", { count: "exact", head: true }).eq("receiver_id", userId).eq("status", "pending");
      return count ?? 0;
    },
  });

  const { data: unreadMap } = useQuery({ queryKey: ["unread", userId], queryFn: () => getUnread(userId) });
  const { data: groupUnreadMap } = useQuery({ queryKey: ["group-unread", userId], queryFn: () => getGroupUnread(userId) });
  const { data: friendList } = useQuery({ queryKey: ["friends"], queryFn: () => getFriends(userId) });
  // Only count chats the user can actually open, so the red dot always clears after reading.
  const friendIds = new Set((friendList ?? []).map((f) => f.id));
  const groupIds = new Set((groups ?? []).map((g) => g.id));
  const unreadTotal = [...Object.entries(unreadMap ?? {}).filter(([id]) => friendIds.has(id)).map(([, n]) => n), ...Object.entries(groupUnreadMap ?? {}).filter(([id]) => groupIds.has(id)).map(([, n]) => n)].reduce((a, b) => a + b, 0);

  useEffect(() => { setUnreadBadge(unreadTotal); }, [unreadTotal]);

  const tab = "flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] font-bold text-muted-foreground transition-colors";
  const active = { className: "text-primary" };
  const dot = (n: number, label: string) => n > 0 && (
    <span aria-label={label} className="absolute -right-2.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold text-destructive-foreground">{n > 99 ? "99+" : n}</span>
  );
  return (
    <div className="flex min-h-[var(--app-h,100dvh)] flex-col bg-sky">
      <header className="sticky top-0 z-10 border-b kb:hidden bg-card/80 backdrop-blur">
        <div className="mx-auto flex max-w-screen-2xl items-center px-4 py-2">
          <Link to="/chats" search={{}} className="flex items-center gap-2 text-lg font-extrabold text-primary">
            <Cloud className="h-6 w-6" /> そらトーク
          </Link>
        </div>
      </header>
      <main className="mx-auto w-full max-w-screen-2xl flex-1 p-2 pb-[4.75rem] sm:p-3 sm:pb-[4.75rem] kb:p-1 kb:pb-1">{children}</main>
      <nav aria-label="メインメニュー" className="fixed inset-x-0 bottom-0 z-20 border-t kb:hidden bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
        <div className="mx-auto flex max-w-xl">
          <Link to="/friends" className={tab} activeProps={active}>
            <span className="relative"><Users className="h-6 w-6" />{dot(pending, `未対応の申請 ${pending}件`)}</span>友だち
          </Link>
          <Link to="/chats" search={{}} className={tab} activeProps={active}>
            <span className="relative"><MessageCircle className="h-6 w-6" />{dot(unreadTotal, `未読 ${unreadTotal}件`)}</span>トーク
          </Link>
          <Link to="/online" className={tab} activeProps={active}>
            <Radio className="h-6 w-6" />オンライン
          </Link>
          <Link to="/settings" className={tab} activeProps={active}>
            <Settings className="h-6 w-6" />設定
          </Link>
        </div>
      </nav>
      <GroupInvitePrompt userId={userId} />
      <NotificationPrompt />
    </div>
  );
}
