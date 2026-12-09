import { useEffect, useState } from "react";
import { Expand, MessageSquareText } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import {
  CHAT_WIDE_VIEW_EVENT,
  getChatWideViewPreference,
  setChatWideViewPreference,
} from "@/lib/chat-layout-preferences";

export function ChatDisplaySetting() {
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    const sync = () => setEnabled(getChatWideViewPreference());
    sync();
    window.addEventListener(CHAT_WIDE_VIEW_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(CHAT_WIDE_VIEW_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  function changeEnabled(next: boolean) {
    setEnabled(next);
    setChatWideViewPreference(next);
  }

  return (
    <section className="rounded-3xl bg-card p-6 shadow-soft">
      <h2 className="flex items-center gap-2 font-bold">
        <MessageSquareText className="h-5 w-5 text-primary" /> チャットの表示
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        会話を開いたとき、一覧と上下のナビを隠してチャットだけを広く表示します。この端末に保存されます。
      </p>
      <label className="mt-4 flex items-center justify-between gap-3 rounded-2xl bg-muted p-4">
        <span className="flex items-center gap-2 font-semibold">
          <Expand className="h-4 w-4 text-primary" /> チャットを大画面で表示
        </span>
        <Switch
          checked={enabled}
          onCheckedChange={changeEnabled}
          aria-label="チャットを大画面で表示"
        />
      </label>
    </section>
  );
}
