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
  asset: string;
  background: string;
  motion: Motion;
};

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
  "おめでとう",
  "助かります",
  "気をつけて",
  "おかえり",
  "いってきます",
  "いってらっしゃい",
  "考え中",
  "なるほど",
  "最高",
  "大丈夫",
  "お腹すいた",
  "お茶しよう",
  "あとでね",
  "拍手",
  "えーん",
  "わくわく",
  "すやすや",
  "急いでます",
  "感謝",
  "また明日",
] as const;
const backgrounds = [
  "#fff0f4",
  "#e8f4ff",
  "#f1eaff",
  "#e8f8ed",
  "#fff1e3",
  "#e4faff",
  "#fffbe1",
  "#f2edff",
  "#e4fbf4",
  "#fff0ed",
  "#fff0fa",
  "#f5f7fb",
  "#fff8df",
  "#e8f7e9",
  "#e9edff",
  "#fbeeff",
  "#eaf8ff",
  "#fff0e5",
  "#fff0f2",
  "#f7efff",
] as const;
const motions: readonly Motion[] = ["sticker-bob", "sticker-wiggle", "sticker-pulse"];
const PAGE_SIZE = 40;
const STICKER_COUNT = 1_000;
const stickerAssetBase = `${import.meta.env.BASE_URL}stickers/handdrawn/`;

const stickerCatalog: readonly StickerDefinition[] = Array.from(
  { length: STICKER_COUNT },
  (_, index) => {
    const serial = index + 1;
    const phrase = moods[Math.floor(index / characters.length)]!;
    const character = characters[index % characters.length]!;
    return {
      id: `hand-${String(serial).padStart(4, "0")}`,
      label: `${phrase} ${character}・手描き ${String(serial).padStart(4, "0")}`,
      caption: phrase,
      asset: `${String(serial).padStart(4, "0")}.svg`,
      background: backgrounds[(index * 7 + Math.floor(index / 13)) % backgrounds.length]!,
      motion: motions[(index * 7 + Math.floor(index / 9)) % motions.length]!,
    };
  },
);

export type StickerId = string;
export const STICKER_CATALOG_SIZE = stickerCatalog.length;
const stickersById: ReadonlyMap<string, StickerDefinition> = new Map(
  stickerCatalog.map((sticker) => [sticker.id, sticker]),
);
const legacyIds: ReadonlyMap<string, { index: number; label: string; motion: Motion }> = new Map([
  ["hello", { index: 1, label: "こんにちは", motion: "sticker-wiggle" }],
  ["heart", { index: 2, label: "ありがとう", motion: "sticker-pulse" }],
  ["sparkle", { index: 3, label: "きらきら", motion: "sticker-pulse" }],
  ["cheer", { index: 4, label: "やったー", motion: "sticker-bob" }],
  ["coffee", { index: 5, label: "ひと休み", motion: "sticker-bob" }],
  ["flower", { index: 6, label: "おつかれさま", motion: "sticker-wiggle" }],
  ["thumbs-up", { index: 7, label: "いいね", motion: "sticker-wiggle" }],
  ["sleepy", { index: 8, label: "おやすみ", motion: "sticker-bob" }],
  ["hug", { index: 9, label: "ぎゅー", motion: "sticker-wiggle" }],
  ["rainbow", { index: 10, label: "にじ", motion: "sticker-pulse" }],
]);

/** Stable, storage-safe message-body token for a built-in sticker. */
export function createStickerToken(id: StickerId): string {
  if (!/^[a-z0-9-]{1,40}$/i.test(id)) throw new Error("スタンプIDが不正です");
  return `[[soratalk-sticker:${id}]]`;
}

function stickerForId(id: string): StickerDefinition | undefined {
  const direct = stickersById.get(id);
  if (direct) return direct;
  const legacy = legacyIds.get(id);
  if (legacy) {
    const sticker = stickerCatalog[legacy.index - 1];
    return sticker
      ? { ...sticker, label: legacy.label, caption: legacy.label, motion: legacy.motion }
      : undefined;
  }

  // Keep every previously sent v-character-mood-theme token readable without storing sticker data in the DB.
  const oldId = /^v-(\d{1,2})-(\d{1,2})-(\d{1,2})$/.exec(id);
  if (!oldId) return undefined;
  const character = Number(oldId[1]);
  const mood = Number(oldId[2]);
  const theme = Number(oldId[3]);
  if (character >= 40 || mood >= 20 || theme >= 25) return undefined;
  const oldOrdinal = character * 500 + mood * 25 + theme;
  return stickerCatalog[oldOrdinal % STICKER_COUNT];
}

export function stickerIdFromBody(body: string): string | null {
  const match = /^\[\[soratalk-sticker:([a-z0-9-]{1,40})\]\]$/i.exec(body);
  return match?.[1] && stickerForId(match[1]) ? match[1] : null;
}

const stickerStyles = `
  @keyframes sticker-bob { 0%, 100% { transform: translateY(0) rotate(0); } 50% { transform: translateY(-0.18em) rotate(-3deg); } }
  @keyframes sticker-wiggle { 0%, 100% { transform: rotate(0deg); } 25% { transform: rotate(-8deg); } 75% { transform: rotate(8deg); } }
  @keyframes sticker-pulse { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.08); } }
  .sticker-bob, .sticker-wiggle, .sticker-pulse { display: inline-flex; transform-origin: 50% 72%; animation-duration: 1.3s; animation-timing-function: ease-in-out; animation-iteration-count: infinite; }
  .sticker-bob { animation-name: sticker-bob; }
  .sticker-wiggle { animation-name: sticker-wiggle; }
  .sticker-pulse { animation-name: sticker-pulse; }
  @media (prefers-reduced-motion: reduce) {
    .sticker-bob, .sticker-wiggle, .sticker-pulse { animation: none !important; transform: none !important; }
  }
`;
const stickerStyleElement = <style>{stickerStyles}</style>;

export type StickerPickerProps = { onPick: (token: string) => void; disabled?: boolean };

/** Searchable, paginated catalog of 1,000 separately stored animated SVG illustrations. */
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
          placeholder="手描きスタンプ1,000種類から検索"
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
            style={{ backgroundColor: sticker.background }}
            aria-label={`スタンプ: ${sticker.label}`}
            title={sticker.label}
            disabled={disabled}
            onClick={() => onPick(createStickerToken(sticker.id))}
          >
            <span aria-hidden="true" className={sticker.motion}>
              <img
                src={`${stickerAssetBase}${sticker.asset}`}
                alt=""
                width={56}
                height={56}
                loading="lazy"
                draggable={false}
                className="h-14 w-14 object-contain"
              />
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
  const sticker = stickerForId(id);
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
      style={{ backgroundColor: sticker.background }}
    >
      {stickerStyleElement}
      <span
        className={sticker.motion}
        role="img"
        aria-label={sticker.label}
        title={sticker.label}
        data-sticker-id={sticker.id}
      >
        <img
          src={`${stickerAssetBase}${sticker.asset}`}
          alt=""
          width={96}
          height={96}
          loading="lazy"
          draggable={false}
          className="h-24 w-24 object-contain"
        />
      </span>
      <span className="text-xs font-semibold text-foreground">{sticker.caption}</span>
    </span>
  );
}
