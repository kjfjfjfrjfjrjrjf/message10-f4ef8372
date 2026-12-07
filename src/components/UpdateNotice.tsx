import { useEffect, useState } from "react";
import { ArrowRight, CalendarDays, CheckCircle2, History, Megaphone, Sparkles } from "lucide-react";
import {
  APP_VERSION,
  detectDeviceKind,
  releaseSeenKey,
  RELEASE_NOTES,
  type DeviceKind,
} from "@/lib/release-notes";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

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
const autoOpenDelay: Record<DeviceKind, number> = {
  ipad: 800,
  iphone: 600,
  android: 700,
  desktop: 1200,
};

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

export function UpdateNotice() {
  const [latest, ...history] = RELEASE_NOTES;
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(false);
  const [device, setDevice] = useState<DeviceKind>("desktop");
  const [selectedVersion, setSelectedVersion] = useState<string | null>(null);
  const compact = device === "iphone" || device === "android";

  useEffect(() => {
    const current = detectDeviceKind(navigator.userAgent, navigator.maxTouchPoints);
    const seen = hasSeenRelease(current);
    setDevice(current);
    setUnread(!seen);
    if (seen) return;
    const timer = window.setTimeout(() => {
      if (document.visibilityState !== "visible") return;
      setOpen(true);
      markReleaseSeen(current);
      setUnread(false);
    }, autoOpenDelay[current]);
    return () => window.clearTimeout(timer);
  }, []);

  if (!latest) return null;

  const markSeenAndOpen = (next: boolean) => {
    setOpen(next);
    if (!next) setSelectedVersion(null);
    if (next) {
      markReleaseSeen(device);
      setUnread(false);
    }
  };
  const selectedRelease = selectedVersion
    ? RELEASE_NOTES.find((release) => release.version === selectedVersion)
    : null;
  const modalWidth = compact
    ? "max-w-[calc(100%-1rem)]"
    : device === "ipad"
      ? "max-w-xl"
      : "max-w-2xl";

  return (
    <Dialog open={open} onOpenChange={markSeenAndOpen}>
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="relative h-8 gap-1.5 rounded-full border border-primary/20 bg-primary/5 px-3 text-xs font-bold text-primary hover:bg-primary/10"
          aria-label={`更新のお知らせ。${unread ? "新着あり。" : ""}現在のバージョン ${APP_VERSION}`}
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
      </DialogTrigger>
      <DialogContent
        className={`${modalWidth} max-h-[88dvh] overflow-y-auto border-0 bg-background/95 p-0 shadow-2xl backdrop-blur sm:rounded-2xl [&>button]:text-white [&>button]:opacity-90`}
      >
        <div className="overflow-hidden rounded-[inherit]">
          <div className="relative overflow-hidden bg-gradient-to-br from-primary via-sky-500 to-cyan-400 px-6 pb-7 pt-6 text-primary-foreground sm:px-8">
            <div className="pointer-events-none absolute -right-12 -top-16 h-48 w-48 rounded-full bg-white/15 blur-2xl" />
            <div className="pointer-events-none absolute -bottom-20 left-1/3 h-40 w-40 rounded-full bg-cyan-200/20 blur-2xl" />
            <DialogHeader className="relative text-left">
              <div className="mb-3 flex items-center gap-2 text-sm font-bold text-white/85">
                <Sparkles className="h-4 w-4" />
                そらトークをアップデートしました
              </div>
              <DialogTitle className="text-2xl font-black tracking-tight text-white sm:text-3xl">
                更新のお知らせ
              </DialogTitle>
              <DialogDescription className="text-white/80">
                {deviceName[device]}向けの最新情報です。
              </DialogDescription>
            </DialogHeader>
            <div className="relative mt-5 flex flex-wrap items-center gap-3">
              <span className="rounded-full bg-white px-3 py-1 text-sm font-black text-primary shadow-sm">
                現在 v{APP_VERSION}
              </span>
              <span className="flex items-center gap-1.5 text-xs font-medium text-white/85">
                <CalendarDays className="h-3.5 w-3.5" />
                {formatDate(latest.date)}更新
              </span>
              {unread && (
                <span className="rounded-full bg-white/20 px-2.5 py-1 text-xs font-bold text-white">
                  新着
                </span>
              )}
            </div>
          </div>

          <div className="space-y-7 p-6 sm:p-8">
            <section
              className="rounded-2xl border border-primary/20 bg-primary/5 p-4 sm:p-5"
              aria-labelledby="latest-release-title"
            >
              <div className="mb-4 flex items-start justify-between gap-3">
                <div>
                  <p className="mb-1 text-xs font-bold uppercase tracking-[0.18em] text-primary">
                    Latest update
                  </p>
                  <h3 id="latest-release-title" className="text-lg font-black leading-snug">
                    v{latest.version}｜{latest.title}
                  </h3>
                </div>
                <span className="shrink-0 rounded-full bg-primary px-2.5 py-1 text-[11px] font-bold text-primary-foreground">
                  最新
                </span>
              </div>
              <ul className="grid gap-2 sm:grid-cols-2">
                {latest.items.map((item) => (
                  <li
                    key={item}
                    className="flex gap-2 text-sm leading-relaxed text-muted-foreground"
                  >
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
              <Button
                type="button"
                variant="outline"
                className="mt-4 w-full justify-between rounded-xl border-primary/25 bg-background/70 text-sm font-bold hover:bg-primary/10"
                onClick={() => setSelectedVersion(latest.version)}
              >
                v{latest.version}の詳細を見る
                <ArrowRight className="h-4 w-4" />
              </Button>
            </section>

            {history.length > 0 && (
              <section aria-labelledby="release-history-title">
                <div className="mb-4 flex items-center gap-2">
                  <History className="h-4 w-4 text-primary" />
                  <h3 id="release-history-title" className="font-bold">
                    更新履歴
                  </h3>
                </div>
                <div className="relative space-y-5 pl-5 before:absolute before:bottom-2 before:left-[5px] before:top-2 before:w-px before:bg-border">
                  {history.map((release) => (
                    <article key={release.version} className="relative pl-4">
                      <span className="absolute -left-[1px] top-1 h-3 w-3 rounded-full border-2 border-background bg-primary ring-1 ring-primary/30" />
                      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                        <h4 className="font-bold">
                          v{release.version}｜{release.title}
                        </h4>
                        <time dateTime={release.date} className="text-xs text-muted-foreground">
                          {formatDate(release.date)}
                        </time>
                      </div>
                      <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
                        {release.items.map((item) => (
                          <li key={item} className="flex gap-2">
                            <span className="text-primary">•</span>
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                      <Button
                        type="button"
                        variant="link"
                        className="mt-1 h-auto px-0 text-xs font-bold text-primary"
                        onClick={() => setSelectedVersion(release.version)}
                      >
                        このバージョンを詳しく見る
                        <ArrowRight className="ml-1 h-3.5 w-3.5" />
                      </Button>
                    </article>
                  ))}
                </div>
              </section>
            )}

            {selectedRelease && (
              <section
                className="scroll-mt-4 rounded-2xl border-2 border-primary/25 bg-background p-5 shadow-sm"
                aria-labelledby="selected-release-title"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-[0.18em] text-primary">
                      Version detail
                    </p>
                    <h3 id="selected-release-title" className="mt-1 text-xl font-black">
                      v{selectedRelease.version}｜{selectedRelease.title}
                    </h3>
                  </div>
                  <time dateTime={selectedRelease.date} className="text-xs text-muted-foreground">
                    {formatDate(selectedRelease.date)}
                  </time>
                </div>
                <div className="mt-4 space-y-3">
                  {selectedRelease.items.map((item, index) => (
                    <div
                      key={item}
                      className="flex gap-3 rounded-xl bg-muted/50 p-3 text-sm leading-relaxed"
                    >
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-black text-primary">
                        {index + 1}
                      </span>
                      <p>{item}</p>
                    </div>
                  ))}
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  className="mt-3 w-full rounded-xl text-xs text-muted-foreground"
                  onClick={() => setSelectedVersion(null)}
                >
                  詳細を閉じる
                </Button>
              </section>
            )}

            <p className="rounded-xl bg-muted/60 px-4 py-3 text-xs leading-relaxed text-muted-foreground">
              新しいバージョンが公開されると、この端末で一度だけ自動表示し、ヘッダーに新着バッジを付けてお知らせします。
            </p>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
