import { useEffect, useState } from "react";
import {
  CHAT_PHOTO_PRESETS,
  getChatPhotoPreset,
  saveChatPhotoPreset,
  type ChatPhotoPreset,
} from "@/lib/chat-media";

export function PhotoUploadSettings({ userId }: { userId: string }) {
  const [preset, setPreset] = useState<ChatPhotoPreset>("high-quality");

  useEffect(() => setPreset(getChatPhotoPreset(userId)), [userId]);

  function changePreset(value: string) {
    const next = CHAT_PHOTO_PRESETS.find((option) => option.value === value)?.value;
    if (!next) return;
    setPreset(next);
    saveChatPhotoPreset(userId, next);
  }

  return (
    <section className="rounded-3xl bg-card p-6 shadow-soft">
      <h2 className="font-bold">送信画像のサイズと画質</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        写真を選んだときだけ送信前に調整します。標準は高画質です。元の写真ファイルは変更しません。
      </p>
      <label className="mt-3 flex items-center justify-between gap-4 text-sm font-medium">
        <span>画質設定</span>
        <select
          aria-label="送信画像のサイズと画質"
          className="h-10 min-w-44 rounded-xl border border-input bg-background px-3"
          value={preset}
          onChange={(event) => changePreset(event.target.value)}
        >
          {CHAT_PHOTO_PRESETS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
    </section>
  );
}
