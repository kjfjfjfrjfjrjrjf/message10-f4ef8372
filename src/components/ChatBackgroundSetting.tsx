import { useEffect, useState } from "react";
import {
  CHAT_BACKGROUND_CHANGE_EVENT,
  CHAT_BACKGROUND_OPTIONS,
  getChatBackground,
  getChatBackgroundStorageKey,
  setChatBackground,
  type ChatBackground,
  type ChatBackgroundConversationType,
} from "@/lib/chat-backgrounds";

export interface ChatBackgroundSettingProps {
  userId: string;
  conversationType: ChatBackgroundConversationType;
  conversationId: string;
}

export function ChatBackgroundSetting({
  userId,
  conversationType,
  conversationId,
}: ChatBackgroundSettingProps) {
  const [background, setBackground] = useState<ChatBackground>("default");
  const storageKey = getChatBackgroundStorageKey(userId, conversationType, conversationId);

  useEffect(() => {
    const sync = () => setBackground(getChatBackground(userId, conversationType, conversationId));
    const onSameTabChange = (event: Event) => {
      const detail = (event as CustomEvent<{ key?: string; background?: ChatBackground }>).detail;
      if (detail?.key !== storageKey) return;
      if (
        detail.background &&
        CHAT_BACKGROUND_OPTIONS.some((option) => option.value === detail.background)
      ) {
        setBackground(detail.background);
      } else {
        sync();
      }
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === storageKey || event.key === null) sync();
    };

    sync();
    window.addEventListener(CHAT_BACKGROUND_CHANGE_EVENT, onSameTabChange);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(CHAT_BACKGROUND_CHANGE_EVENT, onSameTabChange);
      window.removeEventListener("storage", onStorage);
    };
  }, [userId, conversationType, conversationId, storageKey]);

  function changeBackground(value: string) {
    if (
      !(CHAT_BACKGROUND_OPTIONS as ReadonlyArray<{ value: string }>).some(
        (option) => option.value === value,
      )
    )
      return;
    const next = value as ChatBackground;
    setBackground(next);
    setChatBackground(userId, conversationType, conversationId, next);
  }

  return (
    <section className="rounded-3xl bg-card p-6 shadow-soft">
      <h2 className="font-bold">チャットごとの背景</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        背景はこの端末にだけ保存されます。相手や他の端末の表示には影響しません。
      </p>
      <label className="mt-4 flex flex-col gap-2 font-semibold">
        <span>この会話の背景</span>
        <select
          className="h-10 rounded-xl border border-input bg-background px-3 text-sm font-normal"
          value={background}
          onChange={(event) => changeBackground(event.target.value)}
        >
          {CHAT_BACKGROUND_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
    </section>
  );
}
