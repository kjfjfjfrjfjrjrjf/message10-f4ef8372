import { useEffect, useRef, useState, type ReactNode } from "react";
import { Copy, Download, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

type MediaKind = "image" | "video" | "audio" | "file";

type AttachmentActionsProps = {
  url: string;
  name: string;
  kind: MediaKind;
  mimeType?: string;
  children: ReactNode;
};

async function fetchMedia(url: string) {
  const response = await fetch(url);
  if (!response.ok) throw new Error("メディアを取得できませんでした");
  return response.blob();
}

function downloadBlob(blob: Blob, name: string) {
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = name || "soratalk-media";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

function downloadName(name: string, mimeType?: string) {
  const fallback = name || "soratalk-media";
  if (
    (mimeType === "application/zip" || mimeType === "application/x-zip-compressed") &&
    !/\.zip$/i.test(fallback)
  ) {
    return `${fallback}.zip`;
  }
  return fallback;
}

function startStreamingDownload(url: string, name: string, mimeType?: string) {
  const fileName = downloadName(name, mimeType);
  const downloadUrl = new URL(url);
  downloadUrl.searchParams.set("download", fileName);
  const link = document.createElement("a");
  link.href = downloadUrl.toString();
  link.download = fileName;
  link.rel = "noreferrer";
  document.body.appendChild(link);
  link.click();
  link.remove();
}

export function AttachmentActions({ url, name, kind, mimeType, children }: AttachmentActionsProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const canCopyFile =
    typeof navigator !== "undefined" &&
    kind === "image" &&
    !!navigator.clipboard?.write &&
    typeof ClipboardItem !== "undefined";
  const label =
    kind === "image" ? "写真" : kind === "video" ? "動画" : kind === "audio" ? "音声" : "ファイル";

  useEffect(() => {
    if (!menuOpen) return;
    const close = () => setMenuOpen(false);
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", escape);
    };
  }, [menuOpen]);

  useEffect(
    () => () => {
      if (longPressTimer.current) clearTimeout(longPressTimer.current);
    },
    [],
  );

  async function copyMedia() {
    try {
      if (canCopyFile) {
        const blob = await fetchMedia(url);
        await navigator.clipboard.write([new ClipboardItem({ [blob.type || "image/png"]: blob })]);
        toast.success(`${label}をコピーしました`);
        return;
      }
      if (!navigator.clipboard?.writeText) throw new Error("clipboard unavailable");
      await navigator.clipboard.writeText(url);
      toast.success(`${label}のURLをコピーしました`);
    } catch {
      try {
        if (!navigator.clipboard?.writeText) throw new Error("clipboard unavailable");
        await navigator.clipboard.writeText(url);
        toast.success(`${label}のURLをコピーしました`);
      } catch {
        toast.error(`${label}をコピーできませんでした`);
      }
    }
  }

  async function saveMedia() {
    try {
      const blob = await fetchMedia(url);
      const fileName = downloadName(name || `soratalk-${kind}`, mimeType);
      if (navigator.share && typeof File !== "undefined") {
        const file = new File([blob], fileName, {
          type: blob.type || "application/octet-stream",
        });
        if (navigator.canShare?.({ files: [file] })) {
          await navigator.share({ files: [file], title: name || `そらトークの${label}` });
          toast.success(`${label}を保存する画面を開きました`);
          return;
        }
      }
      downloadBlob(blob, fileName);
      toast.success(`${label}を保存しました`);
    } catch {
      toast.error(`${label}を保存できませんでした`);
    }
  }

  async function downloadMedia() {
    try {
      // Stream directly from storage instead of buffering large media in JavaScript.
      startStreamingDownload(url, name || `soratalk-${kind}`, mimeType);
      toast.success(`${label}のダウンロードを開始しました`);
    } catch {
      try {
        const blob = await fetchMedia(url);
        downloadBlob(blob, downloadName(name || `soratalk-${kind}`, mimeType));
        toast.success(`${label}をファイルとしてダウンロードしました`);
      } catch {
        toast.error(`${label}をダウンロードできませんでした`);
      }
    }
  }

  function startLongPress(event: React.PointerEvent) {
    if (event.pointerType !== "touch") return;
    longPressTimer.current = setTimeout(() => setMenuOpen(true), 550);
  }
  function cancelLongPress() {
    if (longPressTimer.current) clearTimeout(longPressTimer.current);
    longPressTimer.current = undefined;
  }

  const run = (action: () => void | Promise<void>) => {
    setMenuOpen(false);
    void action();
  };
  const controls = (menu = false) => (
    <div
      className={menu ? "grid gap-1" : "mt-1 flex flex-wrap gap-1"}
      aria-label={`${label}の操作`}
    >
      <Button
        type="button"
        size="sm"
        variant="secondary"
        className="h-7 gap-1 px-2 text-xs"
        onClick={() => run(copyMedia)}
      >
        <Copy className="h-3.5 w-3.5" />
        コピー
      </Button>
      <Button
        type="button"
        size="sm"
        variant="secondary"
        className="h-7 gap-1 px-2 text-xs"
        onClick={() => run(saveMedia)}
      >
        <Save className="h-3.5 w-3.5" />
        保存
      </Button>
      <Button
        type="button"
        size="sm"
        variant="secondary"
        className="h-7 gap-1 px-2 text-xs"
        onClick={() => run(downloadMedia)}
      >
        <Download className="h-3.5 w-3.5" />
        ダウンロード
      </Button>
    </div>
  );

  return (
    <div
      className="relative mb-1"
      onContextMenu={(event) => {
        event.preventDefault();
        setMenuOpen(true);
      }}
      onPointerDown={startLongPress}
      onPointerUp={cancelLongPress}
      onPointerCancel={cancelLongPress}
      onPointerLeave={cancelLongPress}
    >
      {children}
      {controls()}
      {menuOpen && (
        <div
          role="menu"
          aria-label={`${label}のメニュー`}
          className="absolute left-1 top-full z-50 min-w-40 rounded-lg border bg-popover p-1 shadow-lg"
          onPointerDown={(event) => event.stopPropagation()}
        >
          {controls(true)}
        </div>
      )}
    </div>
  );
}
