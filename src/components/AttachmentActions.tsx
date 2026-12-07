import { useEffect, useRef, useState, type ReactNode } from "react";
import { Copy, Download, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { downloadAttachment, fetchAttachmentBlob, saveAttachment } from "@/lib/attachment-download";

type MediaKind = "image" | "video" | "audio" | "file";

type AttachmentActionsProps = {
  url: string;
  name: string;
  kind: MediaKind;
  mimeType?: string;
  children: ReactNode;
};

export function AttachmentActions({ url, name, kind, mimeType, children }: AttachmentActionsProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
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
        const blob = await fetchAttachmentBlob(url);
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
      const result = await saveAttachment(
        url,
        name || `soratalk-${kind}`,
        name || `そらトークの${label}`,
        mimeType ||
          (kind === "image"
            ? "image/png"
            : kind === "video"
              ? "video/mp4"
              : kind === "audio"
                ? "audio/mpeg"
                : "application/octet-stream"),
        kind !== "file",
      );
      toast.success(
        result === "shared" ? `${label}を保存する画面を開きました` : `${label}を保存しました`,
      );
    } catch {
      toast.error(`${label}を保存できませんでした`);
    }
  }

  async function downloadMedia() {
    try {
      await downloadAttachment(url, name || `soratalk-${kind}`, mimeType);
      toast.success(`${label}のダウンロードを開始しました`);
    } catch {
      toast.error(`${label}をダウンロードできませんでした`);
    }
  }

  function startLongPress(event: React.PointerEvent) {
    if (event.pointerType !== "touch" || busyRef.current) return;
    longPressTimer.current = setTimeout(() => setMenuOpen(true), 550);
  }
  function cancelLongPress() {
    if (longPressTimer.current) clearTimeout(longPressTimer.current);
    longPressTimer.current = undefined;
  }

  const run = async (action: () => void | Promise<void>) => {
    // The ref also guards clicks before React has rendered the disabled buttons.
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    cancelLongPress();
    setMenuOpen(false);
    try {
      await action();
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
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
        disabled={busy}
        onClick={() => void run(copyMedia)}
      >
        <Copy className="h-3.5 w-3.5" />
        コピー
      </Button>
      <Button
        type="button"
        size="sm"
        variant="secondary"
        className="h-7 gap-1 px-2 text-xs"
        disabled={busy}
        onClick={() => void run(saveMedia)}
      >
        <Save className="h-3.5 w-3.5" />
        保存
      </Button>
      <Button
        type="button"
        size="sm"
        variant="secondary"
        className="h-7 gap-1 px-2 text-xs"
        disabled={busy}
        onClick={() => void run(downloadMedia)}
      >
        <Download className="h-3.5 w-3.5" />
        ダウンロード
      </Button>
    </div>
  );

  return (
    <div
      className="relative mb-1"
      aria-busy={busy}
      onContextMenu={(event) => {
        event.preventDefault();
        if (!busyRef.current) setMenuOpen(true);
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
