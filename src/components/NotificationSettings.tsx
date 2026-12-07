import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Bell } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  DEFAULT_NOTIF,
  getFriends,
  getMutes,
  getNotifSettings,
  saveNotifSettings,
  setMuted,
  type NotifSettings,
} from "@/lib/data";
import { disablePush, enablePush, getPushState, type PushState } from "@/lib/push-client";
import { UserAvatar } from "@/components/UserAvatar";

const ROWS: { key: keyof NotifSettings; label: string }[] = [
  { key: "messages", label: "新しいメッセージ" },
  { key: "calls", label: "通話・会議の着信" },
  { key: "ringtone", label: "着信音・通知音" },
  { key: "friend_requests", label: "フレンド申請" },
];

const PUSH_HELP: Record<PushState, string> = {
  on: "この端末では、サイトを閉じていても通知が届きます。",
  off: "オンにすると、サイトを閉じていても通知が届きます。",
  denied:
    "ブラウザで通知がブロックされています。ブラウザの設定から、このサイトの通知を許可してください。",
  "ios-install":
    "iPhoneでは、共有ボタンから「ホーム画面に追加」をして、ホーム画面のアイコンから開くとオンにできます。",
  unsupported: "このブラウザはバックグラウンド通知に対応していません。",
};

export function NotificationSettingsButton({ userId }: { userId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="通知設定">
          <Bell className="h-4 w-4" />
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>通知設定</DialogTitle>
          <DialogDescription>どの通知を受け取るか選べます。</DialogDescription>
        </DialogHeader>
        {open && <NotificationSettingsPanel userId={userId} />}
      </DialogContent>
    </Dialog>
  );
}

export function NotificationSettingsPanel({ userId }: { userId: string }) {
  const qc = useQueryClient();
  const open = true;
  const [push, setPush] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const settings = useQuery({
    queryKey: ["notif-settings", userId],
    queryFn: () => getNotifSettings(userId),
  });
  const mutes = useQuery({ queryKey: ["mutes"], queryFn: getMutes });
  const friends = useQuery({
    queryKey: ["friends"],
    queryFn: () => getFriends(userId),
    enabled: open,
  });

  useEffect(() => {
    if (open)
      getPushState()
        .then(setPush)
        .catch(() => setPush("unsupported"));
  }, [open]);

  async function toggle(key: keyof NotifSettings, v: boolean) {
    const next = { ...(settings.data ?? DEFAULT_NOTIF), [key]: v };
    qc.setQueryData(["notif-settings", userId], next);
    try {
      await saveNotifSettings(userId, next);
    } catch {
      toast.error("保存できませんでした");
      qc.invalidateQueries({ queryKey: ["notif-settings"] });
    }
  }
  async function togglePush(v: boolean) {
    setBusy(true);
    try {
      setPush(v ? await enablePush() : await disablePush());
    } catch {
      toast.error("通知をオンにできませんでした");
    }
    setBusy(false);
  }
  async function toggleFriend(id: string, notify: boolean) {
    await setMuted(userId, id, !notify);
    qc.invalidateQueries({ queryKey: ["mutes"] });
  }

  const s = settings.data ?? DEFAULT_NOTIF;
  const muted = new Set(mutes.data ?? []);
  return (
    <div className="space-y-4">
      <section className="rounded-2xl bg-muted p-4">
        <label className="flex items-center justify-between gap-3">
          <span className="font-bold">サイトを閉じていても通知する</span>
          <Switch
            checked={push === "on"}
            disabled={
              busy ||
              push === null ||
              push === "unsupported" ||
              push === "ios-install" ||
              push === "denied"
            }
            onCheckedChange={togglePush}
            aria-label="サイトを閉じていても通知する"
          />
        </label>
        {push && <p className="mt-2 text-xs text-muted-foreground">{PUSH_HELP[push]}</p>}
      </section>
      <section className="space-y-3">
        <h3 className="text-sm font-bold">通知の種類</h3>
        {ROWS.map((r) => (
          <label key={r.key} className="flex items-center justify-between gap-3">
            <span>{r.label}</span>
            <Switch
              checked={s[r.key]}
              onCheckedChange={(v) => toggle(r.key, v)}
              aria-label={r.label}
            />
          </label>
        ))}
      </section>
      <section className="space-y-2">
        <h3 className="text-sm font-bold">フレンドごとの通知</h3>
        {friends.data?.length === 0 && (
          <p className="text-sm text-muted-foreground">フレンドがいません</p>
        )}
        {friends.data?.map((f) => (
          <label key={f.id} className="flex items-center gap-3">
            <UserAvatar
              userId={f.id}
              name={f.display_name}
              path={f.avatar_path}
              className="h-8 w-8 text-sm"
            />
            <span className="mr-auto">{f.display_name}</span>
            <Switch
              checked={!muted.has(f.id)}
              onCheckedChange={(v) => toggleFriend(f.id, v)}
              aria-label={`${f.display_name}さんの通知`}
            />
          </label>
        ))}
      </section>
    </div>
  );
}
