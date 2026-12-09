import { useMemo, useState } from "react";
import {
  CHAT_BACKGROUND_OPTIONS,
  getChatBackgroundStyle,
  isChatBackground,
  setChatBackground,
  type ChatBackgroundConversationType,
} from "@/lib/chat-backgrounds";
import { useChatBackground } from "@/hooks/use-chat-background";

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
  const background = useChatBackground(userId, conversationType, conversationId);
  const [query, setQuery] = useState("");
  const filteredOptions = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    if (!needle) return CHAT_BACKGROUND_OPTIONS;
    return CHAT_BACKGROUND_OPTIONS.filter((option) =>
      option.label.toLocaleLowerCase().includes(needle),
    );
  }, [query]);
  const selectedLabel =
    CHAT_BACKGROUND_OPTIONS.find((option) => option.value === background)?.label ?? "既定";

  function changeBackground(value: string) {
    if (isChatBackground(value)) {
      setChatBackground(userId, conversationType, conversationId, value);
    }
  }

  return (
    <section className="rounded-3xl bg-card p-5 shadow-soft">
      <h2 className="font-bold">チャットごとの背景</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        背景はこの端末に保存され、選ぶとすぐに画面へ反映されます。
      </p>

      <div className="mt-4 flex items-center justify-between gap-2 text-sm">
        <span>
          選択中：<strong>{selectedLabel}</strong>
        </span>
        <span className="shrink-0 text-muted-foreground">{filteredOptions.length}種類</span>
      </div>

      <label className="mt-3 block text-sm font-semibold" htmlFor="chat-background-search">
        背景を検索
        <input
          id="chat-background-search"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="例：空、桜、森"
          className="mt-1 h-10 w-full rounded-xl border border-input bg-background px-3 font-normal"
        />
      </label>

      <div className="mt-3 flex items-center gap-2">
        <button
          type="button"
          aria-pressed={background === "default"}
          onClick={() => changeBackground("default")}
          className={`flex min-h-11 items-center gap-2 rounded-xl border px-3 py-2 text-sm transition-colors ${background === "default" ? "border-primary ring-2 ring-primary/30" : "border-border hover:bg-accent"}`}
        >
          <span className="h-7 w-7 rounded-lg border bg-muted" aria-hidden="true" />
          既定の背景
        </button>
        <span className="text-xs text-muted-foreground">100種類から選択</span>
      </div>

      {filteredOptions.length > 0 ? (
        <div
          role="group"
          aria-label="背景候補"
          className="mt-3 grid max-h-[min(42dvh,22rem)] grid-cols-4 gap-2 overflow-y-auto overscroll-contain pr-1 sm:grid-cols-6"
        >
          {filteredOptions.map((option) => {
            const selected = background === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-label={option.label}
                aria-pressed={selected}
                title={option.label}
                onClick={() => changeBackground(option.value)}
                style={getChatBackgroundStyle(option.value)}
                className={`flex h-14 min-w-0 items-end rounded-xl border p-1.5 text-left transition hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${selected ? "border-primary ring-2 ring-primary" : "border-border"}`}
              >
                <span className="max-w-full truncate rounded-md bg-background/85 px-1.5 py-0.5 text-[10px] font-semibold text-foreground shadow-sm">
                  {option.label}
                </span>
              </button>
            );
          })}
        </div>
      ) : (
        <p className="mt-4 rounded-xl bg-muted p-3 text-sm text-muted-foreground">
          一致する背景がありません。
        </p>
      )}

      <p className="mt-3 text-xs text-muted-foreground" aria-live="polite">
        選択した背景はこのトークだけに反映されます。
      </p>
    </section>
  );
}
