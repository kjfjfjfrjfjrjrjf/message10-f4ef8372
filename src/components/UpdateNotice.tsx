import { useEffect, useMemo, useRef, useState } from "react";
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
    usage: "このバージョンの機能は通常どおり利用できます。",
    platforms: { ipad: "対応", iphone: "対応", android: "対応", desktop: "対応" },
  }));
}

export function UpdateNotice() {
  const [latest, ...history] = RELEASE_NOTES;
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(false);
  const [device, setDevice] = useState<DeviceKind>("desktop");
  const [selectedVersion, setSelectedVersion] = useState<string | null>(null);
  const [category, setCategory] = useState<(typeof categories)[number]>("すべて");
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

  const allReleases = latest ? [latest, ...history] : [];
  const filteredHistory = useMemo(
    () =>
      history.filter(
        (release) =>
          category === "すべて" ||
          detailsFor(release).some((detail) => detail.category === category),
      ),
    [category, history],
  );
  const selectedRelease = selectedVersion
    ? allReleases.find((release) => release.version === selectedVersion)
    : null;
  const selectedDetails = selectedRelease ? detailsFor(selectedRelease) : [];
  const visibleSelectedDetails =
    category === "すべて"
      ? selectedDetails
      : selectedDetails.filter((detail) => detail.category === category);

  if (!latest) return null;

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
        aria-label={`更新のお知らせ。${unread ? "新着あり。" : ""}現在のバージョン ${APP_VERSION}`}
        onClick={toggle}
      >
        <Megaphone className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">更新情報</span>
        <span>v{APP_VERSION}</span>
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
            <h2 className="mt-1 text-xl font-black">v{APP_VERSION}の更新内容</h2>
            <p className="mt-1 text-xs text-white/80">
              {deviceName[device]}向け・{formatDate(latest.date)}更新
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
                variant={category === item ? "default" : "outline"}
                className="h-8 rounded-full px-3 text-xs"
                onClick={() => setCategory(item)}
              >
                {item}
              </Button>
            ))}
          </div>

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
              onClick={() => setSelectedVersion(latest.version)}
            >
              詳しく見る
              <CheckCircle2 className="h-4 w-4" />
            </Button>
          </article>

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
                  onClick={() => setSelectedVersion(release.version)}
                >
                  詳しく見る
                </Button>
              </article>
            ))}
            {!filteredHistory.length && (
              <p className="py-4 text-center text-sm text-muted-foreground">
                該当する更新はありません。
              </p>
            )}
          </div>

          {selectedRelease && (
            <article
              className="mt-5 rounded-xl border-2 border-primary/25 bg-muted/30 p-4"
              aria-label={`v${selectedRelease.version}の詳細`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-primary">
                    バージョン詳細
                  </p>
                  <h3 className="mt-1 font-black">
                    v{selectedRelease.version}｜{selectedRelease.title}
                  </h3>
                </div>
                <time dateTime={selectedRelease.date} className="text-xs text-muted-foreground">
                  {formatDate(selectedRelease.date)}
                </time>
              </div>
              <div className="mt-3 space-y-3">
                {visibleSelectedDetails.map((detail, index) => (
                  <div
                    key={`${detail.text}-${index}`}
                    className="rounded-xl bg-background p-3 text-sm"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-primary/10 px-2 py-1 text-[11px] font-bold text-primary">
                        {detail.category}
                      </span>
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
                {!visibleSelectedDetails.length && (
                  <p className="text-sm text-muted-foreground">このカテゴリの詳細はありません。</p>
                )}
              </div>
            </article>
          )}
        </section>
      )}
    </div>
  );
}
