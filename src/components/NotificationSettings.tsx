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
  getGroups,
  getMutes,
  getNotifSettings,
  saveNotifSettings,
  setMuted,
  type NotifSettings,
} from "@/lib/data";
import { disablePush, enablePush, getPushState, type PushState } from "@/lib/push-client";
import { sendTestNotification } from "@/lib/notify.functions";
import { UserAvatar } from "@/components/UserAvatar";
import {
  DEFAULT_QUIET_HOURS,
  getQuietHours,
  isValidTimeZone,
  saveQuietHours,
  type QuietHours,
} from "@/lib/quiet-hours";
import { getChatSound, saveChatSound, type ChatSound } from "@/lib/sound";
import { localizedUiText } from "@/lib/app-i18n";
import { useUiPreferences } from "@/lib/ui-preferences";

const ROWS: { key: keyof NotifSettings; label: string }[] = [
  { key: "messages", label: "新しいメッセージ" },
  { key: "calls", label: "通話・会議の着信" },
  { key: "ringtone", label: "着信音・通知音" },
  { key: "friend_requests", label: "フレンド申請" },
  { key: "hide_content", label: "通知内容を隠す" },
];
const rowEnglish: Record<string, string> = {
  新しいメッセージ: "New messages",
  "通話・会議の着信": "Incoming calls and meetings",
  "着信音・通知音": "Ringtones and notification sounds",
  フレンド申請: "Friend requests",
  通知内容を隠す: "Hide notification content",
};

const PUSH_HELP: Record<PushState, string> = {
  on: "この端末では、サイトを閉じていても通知が届きます。",
  off: "オンにすると、サイトを閉じていても通知が届きます。",
  denied:
    "ブラウザで通知がブロックされています。ブラウザの設定から、このサイトの通知を許可してください。",
  "sync-error":
    "この端末の通知購読を保存できませんでした。ネットワークを確認して、スイッチをもう一度オンにしてください。",
  "server-unconfigured":
    "この端末の購読は保存済みですが、サーバーのVAPID_PRIVATE_JWKが未設定です。管理者が公開鍵と対になる秘密鍵を登録するまで、サイトを閉じた通知は届きません。",
  "ios-install":
    "iPhoneでは、共有ボタンから「ホーム画面に追加」をして、ホーム画面のアイコンから開くとオンにできます。",
  "needs-resubscribe":
    "この端末の通知が続けて失敗しています。スイッチをいったんオフにして、もう一度オンにしてください。",
  unsupported: "このブラウザはバックグラウンド通知に対応していません。",
};

const pushHelpEnglish: Record<PushState, string> = {
  on: "Notifications arrive on this device even when the site is closed.",
  off: "Turn this on to receive notifications when the site is closed.",
  denied:
    "Browser notifications are blocked. Allow notifications for this site in browser settings.",
  "sync-error":
    "This device's notification subscription could not be saved. Check the network and turn the switch on again.",
  "server-unconfigured":
    "The subscription is saved, but the server notification key is not configured yet.",
  "ios-install":
    "On iPhone, add this site to the Home Screen from the Share menu, then open it from the icon to enable notifications.",
  "needs-resubscribe":
    "Notifications on this device have failed repeatedly. Turn the switch off, then on again.",
  unsupported: "This browser does not support background notifications.",
};

export function NotificationSettingsButton({ userId }: { userId: string }) {
  const { language } = useUiPreferences();
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={localizedUiText(language, "通知設定", "Notification settings")}
        >
          <Bell className="h-4 w-4" />
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {localizedUiText(language, "通知設定", "Notification settings")}
          </DialogTitle>
          <DialogDescription>
            {localizedUiText(
              language,
              "どの通知を受け取るか選べます。",
              "Choose which notifications you receive.",
            )}
          </DialogDescription>
        </DialogHeader>
        {open && <NotificationSettingsPanel userId={userId} />}
      </DialogContent>
    </Dialog>
  );
}

export function NotificationSettingsPanel({ userId }: { userId: string }) {
  const { language } = useUiPreferences();
  const qc = useQueryClient();
  const open = true;
  const [push, setPush] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [, setSoundRevision] = useState(0);
  const [timeZoneDraft, setTimeZoneDraft] = useState("");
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
  const groups = useQuery({
    queryKey: ["groups", userId],
    queryFn: () => getGroups(userId),
    enabled: open,
  });

  useEffect(() => {
    if (open)
      getPushState()
        .then(setPush)
        .catch(() => setPush("unsupported"));
  }, [open]);

  useEffect(() => setQuiet(getQuietHours(userId)), [userId]);
  useEffect(() => {
    if (settings.data?.quiet_hours_timezone) setTimeZoneDraft(settings.data.quiet_hours_timezone);
  }, [settings.data?.quiet_hours_timezone]);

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
  async function saveAccountQuiet(patch: Partial<NotifSettings>) {
    const next = { ...(settings.data ?? DEFAULT_NOTIF), ...patch };
    qc.setQueryData(["notif-settings", userId], next);
    try {
      await saveNotifSettings(userId, next);
    } catch {
      toast.error("アカウント通知設定を保存できませんでした");
      qc.invalidateQueries({ queryKey: ["notif-settings", userId] });
    }
  }
  function changeChatSound(conversationKey: string, sound: ChatSound) {
    saveChatSound(userId, conversationKey, sound);
    setSoundRevision((revision) => revision + 1);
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
  async function testNotification() {
    setTesting(true);
    try {
      const result = await sendTestNotification();
      if (result.sent > 0) {
        toast.success(
          "テスト通知を送りました。数秒待っても出ないときは、端末の通知設定を確認してください。",
        );
      } else if (result.removed > 0) {
        toast.error(
          "この端末の通知購読は無効だったため消しました。スイッチをオフにして、もう一度オンにしてください。",
        );
      } else if (result.failed > 0) {
        toast.error("テスト通知を送れませんでした。時間をおいてもう一度お試しください。");
      } else {
        toast.error("この端末の通知がオンになっていません。スイッチをオンにしてください。");
      }
    } catch {
      toast.error("テスト通知を送れませんでした");
    }
    setTesting(false);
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
          <span className="font-bold">
            {localizedUiText(
              language,
              "サイトを閉じていても通知する",
              "Notify when the site is closed",
            )}
          </span>
          <Switch
            checked={
              push === "on" || push === "server-unconfigured" || push === "needs-resubscribe"
            }
            disabled={
              busy ||
              push === null ||
              push === "unsupported" ||
              push === "ios-install" ||
              push === "denied"
            }
            onCheckedChange={togglePush}
            aria-label={localizedUiText(
              language,
              "サイトを閉じていても通知する",
              "Notify when the site is closed",
            )}
          />
        </label>
        {push && (
          <p className="mt-2 text-xs text-muted-foreground">
            {localizedUiText(language, PUSH_HELP[push], pushHelpEnglish[push])}
          </p>
        )}
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="mt-3"
          disabled={testing || busy || push === null}
          onClick={() => void testNotification()}
        >
          {testing
            ? "Sending…"
            : localizedUiText(language, "テスト通知を送る", "Send test notification")}
        </Button>
        <p className="mt-1 text-xs text-muted-foreground">
          押すと、このアカウントの端末に通知を 1
          つ送ります。出ないときは、端末の通知設定を確認してください。
        </p>
      </section>
      <section className="space-y-3">
        <h3 className="text-sm font-bold">
          {localizedUiText(language, "通知の種類", "Notification types")}
        </h3>
        {ROWS.map((r) => (
          <label key={r.key} className="flex items-center justify-between gap-3">
            <span>
              {localizedUiText(language, r.label, rowEnglish[r.label] ?? r.label)}
              {r.key === "hide_content" && (
                <span className="block text-xs text-muted-foreground">
                  個人・グループの通知本文と相手名を一般的な文言にします。
                </span>
              )}
            </span>
            <Switch
              checked={Boolean(s[r.key])}
              disabled={r.key === "hide_content" && s.advanced_settings_available === false}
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
          この端末だけの画面内通知と通知音を指定時間だけ停止します（従来の端末内設定）。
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
      <section className="space-y-3 rounded-2xl bg-muted p-4">
        <div className="flex items-center justify-between gap-3">
          <h3 className="font-bold">アカウントのおやすみ時間</h3>
          <Switch
            checked={s.quiet_hours_enabled}
            disabled={s.advanced_settings_available === false}
            onCheckedChange={(enabled) => void saveAccountQuiet({ quiet_hours_enabled: enabled })}
            aria-label="アカウントのおやすみ時間を有効にする"
          />
        </div>
        <p className="text-xs text-muted-foreground">
          プッシュ通知とアプリ内通知を停止します。曜日・時刻は指定したIANAタイムゾーンで判定します。
        </p>
        {s.advanced_settings_available === false && (
          <p role="status" className="text-xs text-amber-700">
            データベースの追加マイグレーション適用後に利用できます。端末内のおやすみ時間は引き続き利用できます。
          </p>
        )}
        <div className="grid grid-cols-2 gap-2">
          {(["quiet_hours_start", "quiet_hours_end"] as const).map((key) => (
            <label key={key} className="text-xs text-muted-foreground">
              {key === "quiet_hours_start" ? "開始" : "終了"}
              <input
                type="time"
                value={s[key]}
                disabled={!s.quiet_hours_enabled || s.advanced_settings_available === false}
                onChange={(event) => void saveAccountQuiet({ [key]: event.target.value })}
                className="mt-1 w-full rounded-md border bg-background px-2 py-1 text-sm text-foreground"
              />
            </label>
          ))}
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
                checked={s.quiet_hours_days.includes(day as number)}
                disabled={!s.quiet_hours_enabled || s.advanced_settings_available === false}
                onChange={(event) => {
                  const days = event.target.checked
                    ? [...s.quiet_hours_days, day as number].sort()
                    : s.quiet_hours_days.filter((current) => current !== day);
                  void saveAccountQuiet({ quiet_hours_days: days });
                }}
              />
              {label}
            </label>
          ))}
        </div>
        <label className="block text-xs text-muted-foreground">
          IANAタイムゾーン
          <input
            type="text"
            value={timeZoneDraft || s.quiet_hours_timezone}
            disabled={s.advanced_settings_available === false}
            onChange={(event) => setTimeZoneDraft(event.target.value)}
            onBlur={() => {
              if (!isValidTimeZone(timeZoneDraft)) {
                toast.error("有効なIANAタイムゾーンを入力してください（例: Asia/Tokyo）");
                setTimeZoneDraft(s.quiet_hours_timezone);
              } else {
                void saveAccountQuiet({ quiet_hours_timezone: timeZoneDraft });
              }
            }}
            placeholder="Asia/Tokyo"
            className="mt-1 w-full rounded-md border bg-background px-2 py-1 text-sm text-foreground"
            aria-label="おやすみ時間のIANAタイムゾーン"
          />
        </label>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={s.advanced_settings_available === false}
          onClick={() => {
            const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
            if (isValidTimeZone(timeZone))
              void saveAccountQuiet({ quiet_hours_timezone: timeZone });
          }}
        >
          この端末のタイムゾーンを使う
        </Button>
      </section>
      <section className="space-y-2">
        <h3 className="text-sm font-bold">
          {localizedUiText(language, "フレンドごとの通知", "Notifications by friend")}
        </h3>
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
            <select
              value={getChatSound(userId, `friend:${f.id}`)}
              onChange={(event) =>
                changeChatSound(`friend:${f.id}`, event.target.value as ChatSound)
              }
              aria-label={`${f.display_name}さんの通知音`}
              className="rounded-md border bg-background px-2 py-1 text-xs text-foreground"
            >
              <option value="default">標準音</option>
              <option value="bright">明るい音</option>
              <option value="soft">控えめな音</option>
              <option value="off">鳴らさない</option>
            </select>
            <Switch
              checked={!muted.has(f.id)}
              onCheckedChange={(v) => toggleFriend(f.id, v)}
              aria-label={`${f.display_name}さんの通知`}
            />
          </label>
        ))}
      </section>
      <section className="space-y-2">
        <h3 className="text-sm font-bold">
          {localizedUiText(language, "グループごとの通知音", "Notification sounds by group")}
        </h3>
        {groups.data?.length === 0 && (
          <p className="text-sm text-muted-foreground">参加中のグループがありません</p>
        )}
        {groups.data?.map((group) => (
          <label key={group.id} className="flex items-center justify-between gap-3">
            <span className="mr-auto truncate">{group.name}</span>
            <select
              value={getChatSound(userId, `group:${group.id}`)}
              onChange={(event) =>
                changeChatSound(`group:${group.id}`, event.target.value as ChatSound)
              }
              aria-label={`${group.name}の通知音`}
              className="rounded-md border bg-background px-2 py-1 text-xs text-foreground"
            >
              <option value="default">{localizedUiText(language, "標準音", "Default")}</option>
              <option value="bright">{localizedUiText(language, "明るい音", "Bright")}</option>
              <option value="soft">{localizedUiText(language, "控えめな音", "Soft")}</option>
              <option value="off">{localizedUiText(language, "鳴らさない", "Off")}</option>
            </select>
          </label>
        ))}
      </section>
    </div>
  );
}
