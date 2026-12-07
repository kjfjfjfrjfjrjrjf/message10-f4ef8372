/* eslint-disable react-refresh/only-export-components -- token helpers and catalog metadata are consumed by message renderers. */
import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Motion = "sticker-bob" | "sticker-wiggle" | "sticker-pulse";
type StickerDefinition = {
  id: string;
  label: string;
  emoji: string;
  accent?: string;
  caption?: string;
  background?: string;
  motion?: Motion;
};

const legacyStickers: readonly StickerDefinition[] = [
  { id: "hello", label: "こんにちは", emoji: "👋", motion: "sticker-wiggle" },
  { id: "heart", label: "ありがとう", emoji: "💖" },
  { id: "sparkle", label: "きらきら", emoji: "✨", motion: "sticker-pulse" },
  { id: "cheer", label: "やったー", emoji: "🎉", motion: "sticker-bob" },
  { id: "coffee", label: "ひと休み", emoji: "☕" },
  { id: "flower", label: "おつかれさま", emoji: "🌷" },
  { id: "thumbs-up", label: "いいね", emoji: "👍" },
  { id: "sleepy", label: "おやすみ", emoji: "🌙", motion: "sticker-bob" },
  { id: "hug", label: "ぎゅー", emoji: "🫂", motion: "sticker-wiggle" },
  { id: "rainbow", label: "にじ", emoji: "🌈" },
];

const bases = [
  "🐱",
  "🐶",
  "🐰",
  "🐻",
  "🐼",
  "🦊",
  "🐸",
  "🐵",
  "🐧",
  "🐥",
  "🦄",
  "🐨",
  "🐯",
  "🦁",
  "🐮",
  "🐷",
  "🐹",
  "🦥",
  "🦉",
  "🐙",
  "🐢",
  "🦋",
  "🐝",
  "🐳",
  "🦖",
  "🦕",
  "🐺",
  "🦝",
  "🦔",
  "🐬",
  "🍓",
  "🍋",
  "🍉",
  "🍑",
  "🍩",
  "🍰",
  "🍮",
  "🍙",
  "🍜",
  "☕",
] as const;
const moods = [
  "こんにちは",
  "ありがとう",
  "おつかれさま",
  "おはよう",
  "おやすみ",
  "了解です",
  "いいね",
  "大好き",
  "ごめんなさい",
  "びっくり",
  "やったー",
  "応援中",
  "ひと休み",
  "またね",
  "うれしい",
  "しょんぼり",
  "わくわく",
  "よろしく",
  "すごい",
  "がんばって",
] as const;
const themes = [
  ["さくら", "#ffe4ec", "🌸"],
  ["青空", "#dbeafe", "☁️"],
  ["星空", "#e9d5ff", "⭐"],
  ["新緑", "#dcfce7", "🍀"],
  ["夕焼け", "#ffedd5", "🌇"],
  ["海", "#cffafe", "🌊"],
  ["レモン", "#fef9c3", "🍋"],
  ["ラベンダー", "#ede9fe", "💜"],
  ["ミント", "#ccfbf1", "🌱"],
  ["ピーチ", "#ffe4e6", "🍑"],
  ["キャンディ", "#fce7f3", "🍬"],
  ["雲", "#f1f5f9", "☁️"],
  ["ひまわり", "#fef3c7", "🌻"],
  ["森", "#d1fae5", "🌿"],
  ["夜空", "#dbeafe", "🌙"],
  ["チューリップ", "#fae8ff", "🌷"],
  ["雪", "#e0f2fe", "❄️"],
  ["焚き火", "#ffedd5", "🔥"],
  ["ハート", "#ffe4e6", "❤️"],
  ["虹", "#f3e8ff", "🌈"],
  ["ソーダ", "#cffafe", "🫧"],
  ["ぶどう", "#ede9fe", "🍇"],
  ["チョコ", "#f5e7d7", "🍫"],
  ["夜ふかし", "#e0e7ff", "✨"],
  ["ポップ", "#fce7f3", "🎈"],
] as const;

const generatedStickers: StickerDefinition[] = [];
for (let baseIndex = 0; baseIndex < bases.length; baseIndex++) {
  for (let moodIndex = 0; moodIndex < moods.length; moodIndex++) {
    for (let themeIndex = 0; themeIndex < themes.length; themeIndex++) {
      const base = bases[baseIndex]!;
      const mood = moods[moodIndex]!;
      const theme = themes[themeIndex]!;
      generatedStickers.push({
        id: `v-${baseIndex}-${moodIndex}-${themeIndex}`,
        label: `${mood} ${base}・${theme[0]}`,
        emoji: base,
        accent: theme[2],
        caption: mood,
        background: theme[1],
        ...(moodIndex % 3 === 0
          ? { motion: (themeIndex % 2 ? "sticker-wiggle" : "sticker-bob") as Motion }
          : moodIndex % 3 === 1
            ? { motion: "sticker-pulse" as const }
            : {}),
      });
    }
  }
}

// 40 characters × 20 expressions × 25 themes = 20,000 designed combinations.
// Ten legacy IDs are retained for messages already sent; the picker remains exactly 20,000 items.
const stickerCatalog: readonly StickerDefinition[] = [
  ...legacyStickers,
  ...generatedStickers.slice(0, 20_000 - legacyStickers.length),
];
export type StickerId = string;
export const STICKER_CATALOG_SIZE = stickerCatalog.length;
const stickersById: ReadonlyMap<string, StickerDefinition> = new Map(
  stickerCatalog.map((sticker) => [sticker.id, sticker]),
);
const PAGE_SIZE = 48;

/** Stable, storage-safe message-body token for a built-in sticker. */
export function createStickerToken(id: StickerId): string {
  if (!/^[a-z0-9-]{1,40}$/i.test(id)) throw new Error("スタンプIDが不正です");
  return `[[soratalk-sticker:${id}]]`;
}

export function stickerIdFromBody(body: string): string | null {
  const match = /^\[\[soratalk-sticker:([a-z0-9-]{1,40})\]\]$/i.exec(body);
  return match?.[1] && stickersById.has(match[1]) ? match[1] : null;
}

const stickerStyles = `
  @keyframes sticker-bob { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-0.2em); } }
  @keyframes sticker-wiggle { 0%, 100% { transform: rotate(0deg); } 25% { transform: rotate(-9deg); } 75% { transform: rotate(9deg); } }
  @keyframes sticker-pulse { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.12); } }
  .sticker-bob { animation: sticker-bob 1.2s ease-in-out infinite; }
  .sticker-wiggle { animation: sticker-wiggle 1.1s ease-in-out infinite; }
  .sticker-pulse { animation: sticker-pulse 1.3s ease-in-out infinite; }
  @media (prefers-reduced-motion: reduce) {
    .sticker-bob, .sticker-wiggle, .sticker-pulse { animation: none !important; transform: none !important; }
  }
`;
const stickerStyleElement = <style>{stickerStyles}</style>;

export type StickerPickerProps = { onPick: (token: string) => void; disabled?: boolean };

/** Searchable and paginated 20,000-item combinatorial sticker selector. */
export function StickerPicker({ onPick, disabled = false }: StickerPickerProps) {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const filtered = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase("ja");
    return needle
      ? stickerCatalog.filter((item) => item.label.toLocaleLowerCase("ja").includes(needle))
      : stickerCatalog;
  }, [query]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount - 1);
  const pageItems = filtered.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE);

  return (
    <div className="grid min-w-0 gap-2" aria-label="スタンプを選ぶ">
      {stickerStyleElement}
      <label className="relative block">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setPage(0);
          }}
          placeholder="20,000種類から検索"
          aria-label="スタンプを検索"
          className="pl-9"
          disabled={disabled}
        />
      </label>
      <div
        className="grid max-h-[55dvh] grid-cols-4 gap-2 overflow-y-auto sm:grid-cols-6"
        role="group"
        aria-label="スタンプ一覧"
      >
        {pageItems.map((sticker) => (
          <button
            key={sticker.id}
            type="button"
            className="flex min-h-20 min-w-0 flex-col items-center justify-center overflow-hidden rounded-xl border border-border p-1 text-xl transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
            style={sticker.background ? { backgroundColor: sticker.background } : undefined}
            aria-label={`スタンプ: ${sticker.label}`}
            title={sticker.label}
            disabled={disabled}
            onClick={() => onPick(createStickerToken(sticker.id))}
          >
            <span aria-hidden="true" className={sticker.motion ?? ""}>
              {sticker.emoji}
              {sticker.accent ?? ""}
            </span>
            <span className="mt-1 line-clamp-1 max-w-full text-[10px] leading-tight">
              {sticker.caption ?? sticker.label}
            </span>
          </button>
        ))}
        {pageItems.length === 0 && (
          <p className="col-span-full p-4 text-center text-sm text-muted-foreground">
            一致するスタンプはありません。
          </p>
        )}
      </div>
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>
          {filtered.length.toLocaleString("ja-JP")}種類・{currentPage + 1}/{pageCount}ページ
        </span>
        <div className="flex gap-1">
          <Button
            type="button"
            size="sm"
            variant="outline"
            aria-label="前のページ"
            disabled={disabled || currentPage === 0}
            onClick={() => setPage((value) => Math.max(0, value - 1))}
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            aria-label="次のページ"
            disabled={disabled || currentPage + 1 >= pageCount}
            onClick={() => setPage((value) => Math.min(pageCount - 1, value + 1))}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}

export function StickerMessage({ id }: { id: string }) {
  const sticker = stickersById.get(id);
  if (!sticker) {
    return (
      <span
        className="inline-flex items-center rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground"
        role="img"
        aria-label="不明なスタンプ"
      >
        不明なスタンプ
      </span>
    );
  }
  return (
    <span
      className="inline-flex flex-col items-center justify-center rounded-xl p-2 text-4xl"
      style={sticker.background ? { backgroundColor: sticker.background } : undefined}
    >
      {stickerStyleElement}
      <span
        className={sticker.motion ?? ""}
        role="img"
        aria-label={sticker.label}
        title={sticker.label}
      >
        {sticker.emoji}
        {sticker.accent ?? ""}
      </span>
      {sticker.caption && (
        <span className="text-xs font-semibold text-foreground">{sticker.caption}</span>
      )}
    </span>
  );
}
