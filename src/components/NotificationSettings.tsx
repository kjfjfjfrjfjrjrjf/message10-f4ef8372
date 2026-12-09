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
import {
  DEFAULT_QUIET_HOURS,
  getQuietHours,
  saveQuietHours,
  type QuietHours,
} from "@/lib/quiet-hours";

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
  "sync-error":
    "この端末の通知購読を保存できませんでした。ネットワークを確認して、スイッチをもう一度オンにしてください。",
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
  const [quiet, setQuiet] = useState<QuietHours>(() => getQuietHours(userId));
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

  useEffect(() => setQuiet(getQuietHours(userId)), [userId]);

  function updateQuiet(next: QuietHours) {
    setQuiet(next);
    saveQuietHours(userId, next);
  }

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
      <section className="space-y-3 rounded-2xl bg-muted p-4">
        <label className="flex items-center justify-between gap-3">
          <span className="font-bold">通知を停止する時間帯</span>
          <input
            type="checkbox"
            checked={quiet.enabled}
            onChange={(event) => updateQuiet({ ...quiet, enabled: event.target.checked })}
            aria-label="通知を停止する時間帯を有効にする"
          />
        </label>
        <p className="text-xs text-muted-foreground">
          この端末の画面内通知と通知音を指定時間だけ停止します。
        </p>
        <div className="grid grid-cols-2 gap-2">
          <label className="text-xs text-muted-foreground">
            開始
            <input
              type="time"
              value={quiet.start}
              disabled={!quiet.enabled}
              onChange={(event) => updateQuiet({ ...quiet, start: event.target.value })}
              className="mt-1 w-full rounded-md border bg-background px-2 py-1 text-sm text-foreground"
            />
          </label>
          <label className="text-xs text-muted-foreground">
            終了
            <input
              type="time"
              value={quiet.end}
              disabled={!quiet.enabled}
              onChange={(event) => updateQuiet({ ...quiet, end: event.target.value })}
              className="mt-1 w-full rounded-md border bg-background px-2 py-1 text-sm text-foreground"
            />
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          {[
            [0, "日"],
            [1, "月"],
            [2, "火"],
            [3, "水"],
            [4, "木"],
            [5, "金"],
            [6, "土"],
          ].map(([day, label]) => (
            <label key={day} className="flex items-center gap-1 text-xs">
              <input
                type="checkbox"
                checked={quiet.days.includes(day as number)}
                disabled={!quiet.enabled}
                onChange={(event) =>
                  updateQuiet({
                    ...quiet,
                    days: event.target.checked
                      ? [...quiet.days, day as number].sort()
                      : quiet.days.filter((current) => current !== day),
                  })
                }
              />
              {label}
            </label>
          ))}
        </div>
        {!quiet.days.length && quiet.enabled && (
          <button
            type="button"
            className="text-left text-xs text-primary underline"
            onClick={() => updateQuiet({ ...DEFAULT_QUIET_HOURS, enabled: true })}
          >
            曜日を選択してください
          </button>
        )}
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
