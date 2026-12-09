import { useEffect, useState } from "react";

function readDraft(key: string): string {
  if (typeof window === "undefined") return "";
  try {
    return window.localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

export function useChatDraft(key: string) {
  const [text, setText] = useState("");
  const [loadedKey, setLoadedKey] = useState<string | null>(null);

  useEffect(() => {
    setText(readDraft(key));
    setLoadedKey(key);
  }, [key]);

  useEffect(() => {
    if (loadedKey !== key || typeof window === "undefined") return;
    try {
      if (text) window.localStorage.setItem(key, text);
      else window.localStorage.removeItem(key);
    } catch {
      // Drafts are a convenience; storage restrictions must not block chatting.
    }
  }, [key, loadedKey, text]);

  return [text, setText] as const;
}
