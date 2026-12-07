/* eslint-disable react-refresh/only-export-components -- token helpers and catalog metadata are consumed by message renderers. */
import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Motion = "sticker-bob" | "sticker-wiggle" | "sticker-pulse";
type StickerDefinition = {
  id: string;
  label: string;
  caption: string;
  characterIndex: number;
  moodIndex: number;
  themeIndex: number;
  background?: string;
  motion: Motion;
};
type StickerTheme = { label: string; background: string; color: string; accent: string };

const characters = [
  "ねこ",
  "いぬ",
  "うさぎ",
  "くま",
  "パンダ",
  "きつね",
  "かえる",
  "さる",
  "ペンギン",
  "ひよこ",
  "ユニコーン",
  "コアラ",
  "とら",
  "ライオン",
  "うし",
  "ぶた",
  "はむすたー",
  "なまけもの",
  "ふくろう",
  "たこ",
  "かめ",
  "ちょうちょ",
  "みつばち",
  "くじら",
  "きょうりゅう",
  "こきょうりゅう",
  "おおかみ",
  "あらいぐま",
  "はりねずみ",
  "いるか",
  "いちご",
  "レモン",
  "すいか",
  "もも",
  "ドーナツ",
  "ケーキ",
  "プリン",
  "おにぎり",
  "ラーメン",
  "コーヒー",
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
const themes: readonly StickerTheme[] = [
  { label: "さくら", background: "#fff0f4", color: "#f7a9bd", accent: "#d94d78" },
  { label: "青空", background: "#e8f4ff", color: "#8ec5f4", accent: "#3785cb" },
  { label: "星空", background: "#f1eaff", color: "#b6a0eb", accent: "#7957c8" },
  { label: "新緑", background: "#e8f8ed", color: "#8fcf9d", accent: "#438d55" },
  { label: "夕焼け", background: "#fff1e3", color: "#f5b67f", accent: "#d77a3d" },
  { label: "海", background: "#e4faff", color: "#82d1df", accent: "#318fa5" },
  { label: "レモン", background: "#fffbe1", color: "#f3d86f", accent: "#b99b25" },
  { label: "ラベンダー", background: "#f2edff", color: "#c2a8e8", accent: "#8a62bf" },
  { label: "ミント", background: "#e4fbf4", color: "#83d7bd", accent: "#329b7b" },
  { label: "ピーチ", background: "#fff0ed", color: "#f3aa9d", accent: "#cf6b62" },
  { label: "キャンディ", background: "#fff0fa", color: "#edacd7", accent: "#c553a0" },
  { label: "雲", background: "#f5f7fb", color: "#c6d0df", accent: "#70839e" },
  { label: "ひまわり", background: "#fff8df", color: "#f0c75e", accent: "#bd8b20" },
  { label: "森", background: "#e8f7e9", color: "#93c58c", accent: "#528346" },
  { label: "夜空", background: "#e9edff", color: "#9ca9e8", accent: "#5a69bb" },
  { label: "チューリップ", background: "#fbeeff", color: "#dda6e6", accent: "#a351b5" },
  { label: "雪", background: "#eaf8ff", color: "#a8d8ee", accent: "#4d9dc0" },
  { label: "焚き火", background: "#fff0e5", color: "#f5a16d", accent: "#ce6639" },
  { label: "ハート", background: "#fff0f2", color: "#f19cad", accent: "#d44b6b" },
  { label: "虹", background: "#f7efff", color: "#c4a5e8", accent: "#8857be" },
  { label: "ソーダ", background: "#e4fbff", color: "#8ddce8", accent: "#318f9e" },
  { label: "ぶどう", background: "#f2edff", color: "#b8a0e6", accent: "#7956bd" },
  { label: "チョコ", background: "#f7eee7", color: "#c89b79", accent: "#80583e" },
  { label: "夜ふかし", background: "#eef0ff", color: "#9fa9e2", accent: "#5966a6" },
  { label: "ポップ", background: "#fff0f8", color: "#f3a8d2", accent: "#ca5798" },
];
const motions: readonly Motion[] = ["sticker-bob", "sticker-wiggle", "sticker-pulse"];
const legacyStickers: readonly StickerDefinition[] = [
  {
    id: "hello",
    label: "こんにちは",
    caption: "こんにちは",
    characterIndex: 0,
    moodIndex: 0,
    themeIndex: 1,
    motion: "sticker-wiggle",
  },
  {
    id: "heart",
    label: "ありがとう",
    caption: "ありがとう",
    characterIndex: 3,
    moodIndex: 1,
    themeIndex: 18,
    motion: "sticker-pulse",
  },
  {
    id: "sparkle",
    label: "きらきら",
    caption: "きらきら",
    characterIndex: 10,
    moodIndex: 16,
    themeIndex: 2,
    motion: "sticker-pulse",
  },
  {
    id: "cheer",
    label: "やったー",
    caption: "やったー",
    characterIndex: 7,
    moodIndex: 10,
    themeIndex: 12,
    motion: "sticker-bob",
  },
  {
    id: "coffee",
    label: "ひと休み",
    caption: "ひと休み",
    characterIndex: 39,
    moodIndex: 12,
    themeIndex: 22,
    motion: "sticker-bob",
  },
  {
    id: "flower",
    label: "おつかれさま",
    caption: "おつかれさま",
    characterIndex: 2,
    moodIndex: 2,
    themeIndex: 15,
    motion: "sticker-wiggle",
  },
  {
    id: "thumbs-up",
    label: "いいね",
    caption: "いいね",
    characterIndex: 5,
    moodIndex: 6,
    themeIndex: 3,
    motion: "sticker-wiggle",
  },
  {
    id: "sleepy",
    label: "おやすみ",
    caption: "おやすみ",
    characterIndex: 8,
    moodIndex: 4,
    themeIndex: 14,
    motion: "sticker-bob",
  },
  {
    id: "hug",
    label: "ぎゅー",
    caption: "ぎゅー",
    characterIndex: 4,
    moodIndex: 7,
    themeIndex: 9,
    motion: "sticker-wiggle",
  },
  {
    id: "rainbow",
    label: "にじ",
    caption: "にじ",
    characterIndex: 23,
    moodIndex: 14,
    themeIndex: 19,
    motion: "sticker-pulse",
  },
];

const generatedStickers: StickerDefinition[] = [];
for (let characterIndex = 0; characterIndex < characters.length; characterIndex++) {
  for (let moodIndex = 0; moodIndex < moods.length; moodIndex++) {
    for (let themeIndex = 0; themeIndex < themes.length; themeIndex++) {
      const theme = themes[themeIndex]!;
      generatedStickers.push({
        id: `v-${characterIndex}-${moodIndex}-${themeIndex}`,
        label: `${moods[moodIndex]} ${characters[characterIndex]}・${theme.label}`,
        caption: moods[moodIndex]!,
        characterIndex,
        moodIndex,
        themeIndex,
        background: theme.background,
        motion: motions[(characterIndex + moodIndex * 2 + themeIndex) % motions.length]!,
      });
    }
  }
}

// Existing message tokens stay valid; the shared catalog and deterministic SVGs ship with the app.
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

function StickerArtwork({
  sticker,
  size,
}: {
  sticker: StickerDefinition;
  size: "picker" | "message";
}) {
  const theme = themes[sticker.themeIndex % themes.length]!;
  const { characterIndex: character, moodIndex: mood, themeIndex } = sticker;
  const shape = character % 8;
  const variation = (character * 37 + mood * 19 + themeIndex * 11) % 17;
  const scaleX = 0.94 + (variation % 7) * 0.02;
  const scaleY = 0.94 + (Math.floor(variation / 3) % 6) * 0.02;
  const transform = `translate(${60 * (1 - scaleX)} ${60 * (1 - scaleY)}) scale(${scaleX} ${scaleY})`;
  const earStyle = character % 5;
  const sleepy = mood === 4 || mood === 12;
  const surprised = mood === 9 || mood === 18;
  const sad = mood === 8 || mood === 15;
  const happy = [1, 2, 6, 10, 14, 19].includes(mood);
  const spots = (character + mood * 2 + themeIndex) % 4;
  const accessory = (character * 3 + themeIndex + mood) % 5;
  const stroke = "#4b4144";
  return (
    <svg
      className={size === "picker" ? "h-14 w-14 shrink-0" : "h-24 w-24 shrink-0"}
      viewBox="0 0 120 120"
      role="presentation"
      aria-hidden="true"
      data-sticker-artwork="original-svg"
      data-character-index={character}
      data-mood-index={mood}
      data-theme-index={themeIndex}
      data-shape={shape}
    >
      <ellipse cx="60" cy="105" rx="27" ry="5" fill="#41343b" opacity=".12" />
      {earStyle === 0 && (
        <path
          d="M38 43 31 19q-1-5 4-2l18 17m15 0 18-17q5-3 4 2l-7 24"
          fill={theme.color}
          stroke={stroke}
          strokeWidth="3"
          strokeLinejoin="round"
        />
      )}
      {earStyle === 1 && (
        <>
          <circle cx="39" cy="37" r="12" fill={theme.color} stroke={stroke} strokeWidth="3" />
          <circle cx="81" cy="37" r="12" fill={theme.color} stroke={stroke} strokeWidth="3" />
          <circle cx="39" cy="37" r="5" fill="#f2a2ad" />
          <circle cx="81" cy="37" r="5" fill="#f2a2ad" />
        </>
      )}
      {earStyle === 2 && (
        <path
          d="M42 46q-12-12-7-31 14 4 19 25m24 6q12-12 7-31-14 4-19 25"
          fill={theme.color}
          stroke={stroke}
          strokeWidth="3"
          strokeLinejoin="round"
        />
      )}
      {earStyle === 3 && (
        <path
          d="m42 38 1-17 12 13m22 4-1-17-12 13"
          fill={theme.color}
          stroke={stroke}
          strokeWidth="3"
          strokeLinejoin="round"
        />
      )}
      {earStyle === 4 && (
        <path
          d="M36 48Q20 42 24 30q12-2 20 9m40 9q16-6 12-18-12-2-20 9"
          fill={theme.color}
          stroke={stroke}
          strokeWidth="3"
          strokeLinejoin="round"
        />
      )}
      <g transform={transform}>
        <path
          d="M36 48Q39 39 60 39t24 9q13 10 11 34-2 23-17 24H42Q27 103 25 82q-2-24 11-34Z"
          fill={theme.color}
          stroke={stroke}
          strokeWidth="3.4"
          strokeLinejoin="round"
        />
        <path
          d="M37 87q-11 7-14-2-2-7 7-10m53 12q11 7 14-2 2-7-7-10"
          fill="none"
          stroke={stroke}
          strokeWidth="5"
          strokeLinecap="round"
        />
        <path
          d="M45 103q-8 8-14 2m44-2q8 8 14 2"
          fill="none"
          stroke={stroke}
          strokeWidth="4"
          strokeLinecap="round"
        />
        <ellipse cx="60" cy="78" rx="23" ry="17" fill="#fff9f2" opacity=".92" />
        {Array.from({ length: spots }, (_, index) => (
          <circle
            key={index}
            cx={40 + ((index * 13 + variation) % 38)}
            cy={52 + ((index * 9 + character) % 19)}
            r={2 + ((index + themeIndex) % 2)}
            fill={theme.accent}
            opacity=".7"
          />
        ))}
        {sleepy ? (
          <>
            <path
              d="M44 66q5 7 10 0m12 0q5 7 10 0M55 78q5 4 10 0"
              fill="none"
              stroke={stroke}
              strokeWidth="3"
              strokeLinecap="round"
            />
          </>
        ) : surprised ? (
          <>
            <ellipse cx="47" cy="64" rx="3.5" ry="5" fill={stroke} />
            <ellipse cx="73" cy="64" rx="3.5" ry="5" fill={stroke} />
            <ellipse cx="60" cy="79" rx="4" ry="5" fill={stroke} />
          </>
        ) : sad ? (
          <>
            <path
              d="M44 65q5-5 10 0m12 0q5-5 10 0M53 81q7-8 14 0"
              fill="none"
              stroke={stroke}
              strokeWidth="3"
              strokeLinecap="round"
            />
            <path d="M78 69q4 6 0 10-4-4 0-10" fill="#74b8e8" />
          </>
        ) : happy ? (
          <>
            <path
              d="M43 65q5-7 10 0m14 0q5-7 10 0M52 76q8 11 16 0"
              fill="none"
              stroke={stroke}
              strokeWidth="3"
              strokeLinecap="round"
            />
          </>
        ) : (
          <>
            <ellipse cx="47" cy="65" rx="2.7" ry="4" fill={stroke} />
            <ellipse cx="73" cy="65" rx="2.7" ry="4" fill={stroke} />
            <path
              d="M54 78q6 5 12 0"
              fill="none"
              stroke={stroke}
              strokeWidth="2.5"
              strokeLinecap="round"
            />
          </>
        )}
        {!sleepy && (
          <>
            <ellipse cx="37" cy="73" rx="5" ry="2.8" fill="#f18498" opacity=".55" />
            <ellipse cx="83" cy="73" rx="5" ry="2.8" fill="#f18498" opacity=".55" />
          </>
        )}
      </g>
      {accessory === 0 && (
        <path
          d="M60 26q-7-8-12-2 0 6 12 11 12-5 12-11-5-6-12 2Z"
          fill={theme.accent}
          stroke="#fff"
          strokeWidth="1.5"
        />
      )}
      {accessory === 1 && (
        <path
          d="m93 41 2.5 6 6.5.5-5 4.2 1.7 6.3-5.7-3.5-5.5 3.5 1.5-6.3-5-4.2 6.5-.5Z"
          fill="#fff"
          stroke={theme.accent}
          strokeWidth="2"
          strokeLinejoin="round"
        />
      )}
      {accessory === 2 && (
        <path
          d="M39 31q-9-8-14 0 4 7 14 2 9 5 14-2-5-8-14 0Z"
          fill={theme.accent}
          stroke="#fff"
          strokeWidth="1.5"
        />
      )}
      {accessory === 3 && (
        <>
          <path
            d="M89 30q10-10 15 0-5 11-15 0Z"
            fill="#fff"
            stroke={theme.accent}
            strokeWidth="2"
          />
          <path d="M90 30h12" stroke={theme.accent} strokeWidth="1.5" />
        </>
      )}
      {accessory === 4 && (
        <path
          d="M60 17q2 5 7 6-5 2-7 7-2-5-7-7 5-1 7-6Zm27 40q1 3 4 4-3 1-4 4-1-3-4-4 3-1 4-4Z"
          fill="#fff"
          stroke={theme.accent}
          strokeWidth="1.5"
        />
      )}
      {mood === 11 && (
        <path
          d="M18 62v-9m-4 4h9m77 24v-9m-4 4h9"
          stroke={theme.accent}
          strokeWidth="3"
          strokeLinecap="round"
        />
      )}
      {mood === 7 && <path d="M100 67q-5-6-9 0 0 6 9 11 9-5 9-11-4-6-9 0Z" fill="#ef7392" />}
    </svg>
  );
}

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
            <span aria-hidden="true" className={sticker.motion}>
              <StickerArtwork sticker={sticker} size="picker" />
            </span>
            <span className="mt-1 line-clamp-1 max-w-full text-[10px] leading-tight">
              {sticker.caption}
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
      className="inline-flex flex-col items-center justify-center rounded-xl p-2"
      style={sticker.background ? { backgroundColor: sticker.background } : undefined}
    >
      {stickerStyleElement}
      <span className={sticker.motion} role="img" aria-label={sticker.label} title={sticker.label}>
        <StickerArtwork sticker={sticker} size="message" />
      </span>
      <span className="text-xs font-semibold text-foreground">{sticker.caption}</span>
    </span>
  );
}
