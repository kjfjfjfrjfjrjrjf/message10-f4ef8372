import { Megaphone } from "lucide-react";
import { APP_VERSION, RELEASE_NOTES } from "@/lib/release-notes";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

export function UpdateNotice() {
  const latest = RELEASE_NOTES[0];
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button type="button" variant="ghost" size="sm" className="h-8 gap-1 px-2 text-xs text-muted-foreground" aria-label={`更新のお知らせ。現在のバージョン ${APP_VERSION}`}>
          <Megaphone className="h-3.5 w-3.5" />v{APP_VERSION}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>更新のお知らせ</DialogTitle>
          <DialogDescription>現在のバージョン：v{APP_VERSION}</DialogDescription>
        </DialogHeader>
        <div className="space-y-6">
          {RELEASE_NOTES.map((release) => (
            <section key={release.version} className="space-y-2" aria-labelledby={`release-${release.version}`}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 id={`release-${release.version}`} className="font-bold">v{release.version}｜{release.title}</h3>
                <time dateTime={release.date} className="text-xs text-muted-foreground">{release.date}</time>
              </div>
              <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                {release.items.map((item) => <li key={item}>{item}</li>)}
              </ul>
            </section>
          ))}
          {latest && <p className="border-t pt-3 text-xs text-muted-foreground">新しい更新がある場合は、この画面にバージョンと変更内容を追加してお知らせします。</p>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
