import { useEffect, useRef, useState } from "react";
import { CalendarDays, CheckCircle2, Megaphone, Sparkles } from "lucide-react";
import {
  APP_VERSION,
  detectDeviceKind,
  releaseSeenKey,
  RELEASE_NOTES,
  type DeviceKind,
  type ReleaseCategory,
  type ReleaseDetail,
} from "@/lib/release-notes";
import { Button } from "@/components/ui/button";

const formatDate = (date: string) =>
  new Intl.DateTimeFormat("ja-JP", { year: "numeric", month: "long", day: "numeric" }).format(
    new Date(`${date}T00:00:00`),
  );

const deviceName: Record<DeviceKind, string> = {
  ipad: "iPad",
  iphone: "iPhone",
  android: "Android",
  desktop: "デスクトップ",
};

const categories: Array<"すべて" | ReleaseCategory> = [
  "すべて",
  "新機能",
  "改善",
  "不具合修正",
  "性能・安全性",
];

function hasSeenRelease(device: DeviceKind) {
  try {
    return localStorage.getItem(releaseSeenKey(device)) === "1";
  } catch {
    return false;
  }
}

function markReleaseSeen(device: DeviceKind) {
  try {
    localStorage.setItem(releaseSeenKey(device), "1");
  } catch {
    /* Private browsing may block storage. */
  }
}

function detailsFor(release: (typeof RELEASE_NOTES)[number]): ReleaseDetail[] {
  if (release.details?.length) return release.details;
  return release.items.map((text) => ({
    text,
    category: "改善" as const,
    usage: `${release.title}の変更は自動で反映されるため、追加の設定や操作は不要です。`,
    platforms: { ipad: "対応", iphone: "対応", android: "対応", desktop: "対応" },
  }));
}

function ReleaseDetailList({
  release,
  selectedCategories,
  newOnly,
  importantOnly,
}: {
  release: (typeof RELEASE_NOTES)[number];
  selectedCategories: ReleaseCategory[];
  newOnly: boolean;
  importantOnly: boolean;
}) {
  const details = detailsFor(release).filter((detail) => {
    const categoryMatch =
      selectedCategories.length === 0 || selectedCategories.includes(detail.category);
    const newMatch = !newOnly || detail.new === true;
    const importantMatch = !importantOnly || detail.important === true;
    return categoryMatch && newMatch && importantMatch;
  });
  const categoryOrder: ReleaseCategory[] = ["新機能", "改善", "不具合修正", "性能・安全性"];
  return (
    <div
      className="mt-3 space-y-3 rounded-xl border-2 border-primary/25 bg-muted/30 p-3"
      aria-label={`v${release.version}の詳細`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-primary">
            v{release.version} 更新内容の詳細
          </p>
          <p className="mt-1 text-sm font-bold">{release.title}</p>
          <p className="mt-1 text-xs text-muted-foreground">更新日：{formatDate(release.date)}</p>
        </div>
        <span className="text-xs text-muted-foreground">
          全{details.length} / {detailsFor(release).length}項目
        </span>
      </div>
      {categoryOrder.map((category) => {
        const categoryDetails = details.filter((detail) => detail.category === category);
        if (!categoryDetails.length) return null;
        return (
          <section key={category} className="space-y-2" aria-label={category}>
            <h4 className="text-sm font-black text-primary">
              {category}（{categoryDetails.length}）
            </h4>
            <div className="space-y-2">
              {categoryDetails.map((detail, index) => (
                <div
                  key={`${detail.text}-${index}`}
                  className="rounded-xl bg-background p-3 text-sm shadow-sm"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    {detail.new && (
                      <span className="rounded-full bg-sky-500/10 px-2 py-1 text-[11px] font-bold text-sky-700">
                        新着
                      </span>
                    )}
                    {detail.important && (
                      <span className="rounded-full bg-destructive/10 px-2 py-1 text-[11px] font-bold text-destructive">
                        重要
                      </span>
                    )}
                  </div>
                  <p className="mt-2 leading-relaxed">{detail.text}</p>
                  <p className="mt-2 text-xs text-muted-foreground">
                    <span className="font-bold">使い方：</span>
                    {detail.usage}
                  </p>
                  <p className="mt-2 text-xs text-muted-foreground">
                    <span className="font-bold">対応端末：</span>
                    {Object.entries(detail.platforms)
                      .map(([key, value]) => `${deviceName[key as DeviceKind]} ${value}`)
                      .join("・")}
                  </p>
                </div>
              ))}
            </div>
          </section>
        );
      })}
      {!details.length && (
        <p className="text-sm text-muted-foreground">このカテゴリの詳細はありません。</p>
      )}
    </div>
  );
}

export function UpdateNotice() {
  const [latest, ...history] = RELEASE_NOTES;
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(false);
  const [device, setDevice] = useState<DeviceKind>("desktop");
  const [selectedVersion, setSelectedVersion] = useState<string | null>(null);
  const [selectedCategories, setSelectedCategories] = useState<ReleaseCategory[]>([]);
  const [newOnly, setNewOnly] = useState(false);
  const [importantOnly, setImportantOnly] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const current = detectDeviceKind(navigator.userAgent, navigator.maxTouchPoints);
    setDevice(current);
    setUnread(!hasSeenRelease(current));
    if (hasSeenRelease(current)) return;
    const timer = window.setTimeout(
      () => {
        if (document.visibilityState !== "visible") return;
        setOpen(true);
        markReleaseSeen(current);
        setUnread(false);
      },
      current === "desktop" ? 1200 : 700,
    );
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!open) return;
    const closeOnOutside = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", closeOnOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("mousedown", closeOnOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  if (!latest) return null;
  const allReleases = [latest, ...history];
  const filterCategories = categories.slice(1) as ReleaseCategory[];
  const categoryCounts = filterCategories.reduce(
    (counts, category) => {
      counts[category] = allReleases.reduce(
        (total, release) =>
          total + detailsFor(release).filter((detail) => detail.category === category).length,
        0,
      );
      return counts;
    },
    {} as Record<ReleaseCategory, number>,
  );
  const matchesFilters = (release: (typeof RELEASE_NOTES)[number]) => {
    const details = detailsFor(release);
    return details.some(
      (detail) =>
        (selectedCategories.length === 0 || selectedCategories.includes(detail.category)) &&
        (!newOnly || detail.new === true) &&
        (!importantOnly || detail.important === true),
    );
  };
  const latestVisible = matchesFilters(latest);
  const filteredHistory = history.filter(matchesFilters);
  const activeFilterCount = selectedCategories.length + (newOnly ? 1 : 0) + (importantOnly ? 1 : 0);

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next) {
      markReleaseSeen(device);
      setUnread(false);
    }
  };

  return (
    <div ref={rootRef} className="relative">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="relative h-8 gap-1.5 rounded-full border border-primary/20 bg-primary/5 px-3 text-xs font-bold text-primary hover:bg-primary/10"
        aria-expanded={open}
        aria-controls="update-notice-panel"
        aria-label={`更新のお知らせ。${unread ? "新着あり。" : ""}最新の更新情報 v${latest.version}`}
        onClick={toggle}
      >
        <Megaphone className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">更新情報</span>
        <span>v{latest.version}</span>
        {unread && (
          <span className="absolute -right-1 -top-2 rounded-full bg-destructive px-1.5 py-0.5 text-[10px] font-black leading-none text-destructive-foreground shadow-sm">
            新着
          </span>
        )}
      </Button>

      {open && (
        <section
          id="update-notice-panel"
          role="region"
          aria-label="更新のお知らせ"
          className="absolute right-0 z-50 mt-2 max-h-[min(78dvh,44rem)] w-[min(92vw,42rem)] overflow-y-auto rounded-2xl border bg-background p-4 text-foreground shadow-2xl sm:p-5"
        >
          <div className="rounded-xl bg-gradient-to-br from-primary via-sky-500 to-cyan-400 p-4 text-primary-foreground">
            <div className="flex items-center gap-2 text-sm font-bold text-white/85">
              <Sparkles className="h-4 w-4" />
              そらトーク更新のお知らせ
            </div>
            <h2 className="mt-1 text-xl font-black">v{latest.version}の更新内容</h2>
            <p className="mt-1 text-xs text-white/80">
              アプリ本体 v{APP_VERSION}・{deviceName[device]}向け・{formatDate(latest.date)}更新
            </p>
          </div>

          <div
            className="mt-4 flex flex-wrap gap-1.5"
            role="group"
            aria-label="更新カテゴリで絞り込む"
          >
            {categories.map((item) => (
              <Button
                key={item}
                type="button"
                size="sm"
                variant={
                  item === "すべて" || selectedCategories.includes(item) ? "default" : "outline"
                }
                className="h-8 rounded-full px-3 text-xs"
                onClick={() => {
                  if (item === "すべて") {
                    setSelectedCategories([]);
                    return;
                  }
                  setSelectedCategories((current) =>
                    current.includes(item)
                      ? current.filter((category) => category !== item)
                      : [...current, item],
                  );
                }}
              >
                {item === "すべて" ? item : `${item} ${categoryCounts[item] ?? 0}`}
              </Button>
            ))}
            <Button
              type="button"
              size="sm"
              variant={newOnly ? "default" : "outline"}
              className="h-8 rounded-full px-3 text-xs"
              onClick={() => setNewOnly((current) => !current)}
            >
              新着のみ
            </Button>
            <Button
              type="button"
              size="sm"
              variant={importantOnly ? "default" : "outline"}
              className="h-8 rounded-full px-3 text-xs"
              onClick={() => setImportantOnly((current) => !current)}
            >
              重要のみ
            </Button>
            {activeFilterCount > 0 && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-8 rounded-full px-3 text-xs text-muted-foreground"
                onClick={() => {
                  setSelectedCategories([]);
                  setNewOnly(false);
                  setImportantOnly(false);
                }}
              >
                条件をリセット
              </Button>
            )}
          </div>
          {activeFilterCount > 0 && (
            <p className="mt-2 text-xs text-muted-foreground">
              選択中：{selectedCategories.length ? selectedCategories.join("・") : "カテゴリなし"}
              {newOnly && "・新着のみ"}
              {importantOnly && "・重要のみ"}
            </p>
          )}

          {latestVisible && (
            <article className="mt-4 rounded-xl border border-primary/25 bg-primary/5 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-primary">
                    最新アップデート
                  </p>
                  <h3 className="mt-1 font-black">
                    v{latest.version}｜{latest.title}
                  </h3>
                </div>
                <span className="rounded-full bg-primary px-2 py-1 text-[10px] font-bold text-primary-foreground">
                  最新
                </span>
              </div>
              <p className="mt-2 text-sm text-muted-foreground">
                変更項目 {detailsFor(latest).length}件
              </p>
              <Button
                type="button"
                variant="outline"
                className="mt-3 w-full justify-between rounded-xl"
                aria-expanded={selectedVersion === latest.version}
                aria-controls={`release-details-${latest.version}`}
                onClick={() =>
                  setSelectedVersion((current) =>
                    current === latest.version ? null : latest.version,
                  )
                }
              >
                {selectedVersion === latest.version ? "詳細を閉じる" : "詳しく見る"}
                <CheckCircle2 className="h-4 w-4" />
              </Button>
              <div
                id={`release-details-${latest.version}`}
                hidden={selectedVersion !== latest.version}
              >
                {selectedVersion === latest.version && (
                  <ReleaseDetailList
                    release={latest}
                    selectedCategories={selectedCategories}
                    newOnly={newOnly}
                    importantOnly={importantOnly}
                  />
                )}
              </div>
            </article>
          )}

          <div className="mt-5 flex items-center gap-2 text-sm font-bold">
            <CalendarDays className="h-4 w-4 text-primary" />
            更新履歴（{filteredHistory.length}件）
          </div>
          <div className="mt-3 space-y-2">
            {filteredHistory.map((release) => (
              <article key={release.version} className="rounded-xl border p-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="font-bold">
                    v{release.version}｜{release.title}
                  </h3>
                  <time dateTime={release.date} className="text-xs text-muted-foreground">
                    {formatDate(release.date)}
                  </time>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  変更項目 {detailsFor(release).length}件
                </p>
                <Button
                  type="button"
                  variant="link"
                  className="h-auto px-0 text-xs font-bold text-primary"
                  aria-expanded={selectedVersion === release.version}
                  aria-controls={`release-details-${release.version}`}
                  onClick={() =>
                    setSelectedVersion((current) =>
                      current === release.version ? null : release.version,
                    )
                  }
                >
                  {selectedVersion === release.version ? "詳細を閉じる" : "詳しく見る"}
                </Button>
                <div
                  id={`release-details-${release.version}`}
                  hidden={selectedVersion !== release.version}
                >
                  {selectedVersion === release.version && (
                    <ReleaseDetailList
                      release={release}
                      selectedCategories={selectedCategories}
                      newOnly={newOnly}
                      importantOnly={importantOnly}
                    />
                  )}
                </div>
              </article>
            ))}
            {!filteredHistory.length && (
              <p className="py-4 text-center text-sm text-muted-foreground">
                該当する更新はありません。
              </p>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
