import { Info } from "lucide-react";
import { APP_VERSION } from "@/lib/app-version";
import { LATEST_RELEASE_VERSION } from "@/lib/release-notes";

export function AppVersion() {
  return (
    <section className="rounded-3xl bg-card p-6 shadow-soft" aria-labelledby="app-version-title">
      <h2 id="app-version-title" className="flex items-center gap-2 font-bold">
        <Info className="h-5 w-5 text-primary" aria-hidden="true" />
        アプリについて
      </h2>
      <dl className="mt-4 space-y-2 text-sm">
        <div className="flex items-center justify-between gap-4">
          <dt className="text-muted-foreground">現在のバージョン</dt>
          <dd className="rounded-full bg-primary/10 px-3 py-1 font-mono font-bold text-primary">
            v{APP_VERSION}
          </dd>
        </div>
        <div className="flex items-center justify-between gap-4">
          <dt className="text-muted-foreground">最新の更新情報</dt>
          <dd className="font-mono">v{LATEST_RELEASE_VERSION}</dd>
        </div>
      </dl>
      <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
        ビルドごとに現在のバージョンが更新されます。機能の変更内容はヘッダーの更新情報から確認できます。
      </p>
    </section>
  );
}
