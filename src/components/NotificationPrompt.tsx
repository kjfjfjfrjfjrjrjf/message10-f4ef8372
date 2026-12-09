import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Bell } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { enablePush, getPushState, type PushState } from "@/lib/push-client";
import { chime } from "@/lib/sound";

const DISMISS_KEY = "soratalk-notif-prompt-dismissed-at";
const REASK_MS = 3 * 24 * 60 * 60 * 1000; // ask again after 3 days if still off

/** Asks once, after sign-in, to turn on notifications for this device. */
export function NotificationPrompt() {
  const [state, setState] = useState<PushState | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const dismissedAt = Number(localStorage.getItem(DISMISS_KEY) || 0);
    if (dismissedAt && Date.now() - dismissedAt < REASK_MS) return;
    getPushState()
      .then((s) => {
        setState(s);
        const askable =
          s === "ios-install" ||
          (s === "off" && "Notification" in window && Notification.permission === "default");
        if (askable) setOpen(true);
      })
      .catch(() => {});
  }, []);

  function later() {
    localStorage.setItem(DISMISS_KEY, String(Date.now()));
    setOpen(false);
  }

  async function allow() {
    setBusy(true);
    chime();
    try {
      const s = await enablePush();
      if (s === "on") toast.success("通知をオンにしました");
      else if (s === "server-unconfigured")
        toast.error("端末登録は完了しましたが、サーバーの通知設定が未完了です");
      else if (s === "denied")
        toast.error("通知がブロックされました。ブラウザの設定から許可できます");
    } catch {
      toast.error("通知をオンにできませんでした");
    }
    setBusy(false);
    later();
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) later();
      }}
    >
      <DialogContent className="max-w-sm text-center">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-secondary text-primary">
          <Bell className="h-8 w-8" />
        </div>
        <DialogHeader className="text-center sm:text-center">
          <DialogTitle>通知を許可してください</DialogTitle>
          <DialogDescription>
            {state === "ios-install"
              ? "iPhoneで通知と、アイコン右上の赤い丸（未読の数）を出すには、Safariの共有ボタンから「ホーム画面に追加」をして、ホーム画面のアイコンから開き、通知を許可してください。"
              : "メッセージや通話が来たときに、サイトを閉じていてもお知らせが届き、ホーム画面のアイコンに未読の数が赤い丸で出るようになります。"}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="flex-col gap-2 sm:flex-col">
          {state !== "ios-install" && (
            <Button className="w-full rounded-full" disabled={busy} onClick={allow}>
              通知を許可する
            </Button>
          )}
          <Button variant="ghost" className="w-full rounded-full" onClick={later}>
            {state === "ios-install" ? "わかりました" : "あとで"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
