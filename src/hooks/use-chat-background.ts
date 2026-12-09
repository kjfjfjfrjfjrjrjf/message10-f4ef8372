import { useEffect, useState } from "react";
import {
  CHAT_BACKGROUND_CHANGE_EVENT,
  getChatBackground,
  getChatBackgroundStorageKey,
  isChatBackground,
  type ChatBackground,
  type ChatBackgroundConversationType,
} from "@/lib/chat-backgrounds";

export function useChatBackground(
  userId: string,
  conversationType: ChatBackgroundConversationType,
  conversationId: string,
): ChatBackground {
  const storageKey = getChatBackgroundStorageKey(userId, conversationType, conversationId);
  const [background, setBackground] = useState<ChatBackground>("default");

  useEffect(() => {
    const sync = () => setBackground(getChatBackground(userId, conversationType, conversationId));
    const onSameTabChange = (event: Event) => {
      const detail = (event as CustomEvent<{ key?: string; background?: unknown }>).detail;
      if (detail?.key !== storageKey) return;
      if (isChatBackground(detail.background)) setBackground(detail.background);
      else sync();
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

  return background;
}
