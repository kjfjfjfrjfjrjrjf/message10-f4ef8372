import { useEffect } from "react";
import { Download, Printer, Save, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

type ImageLightboxProps = {
  url: string;
  name: string;
  onClose: () => void;
};

async function downloadImage(url: string, name: string) {
  const response = await fetch(url);
  if (!response.ok) throw new Error("画像を取得できませんでした");
  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = name || "soratalk-image";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

async function saveImage(url: string, name: string) {
  const response = await fetch(url);
  if (!response.ok) throw new Error("画像を取得できませんでした");
  const blob = await response.blob();
  if (navigator.share && typeof File !== "undefined") {
    const file = new File([blob], name || "soratalk-image", { type: blob.type || "image/*" });
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: name || "そらトークの画像" });
      return;
    }
  }
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = name || "soratalk-image";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

function printImage(url: string, name: string) {
  // Open synchronously from the button event so Safari/iPadOS does not block the print window.
  const printWindow = window.open("about:blank", "_blank");
  if (!printWindow) throw new Error("印刷画面を開けませんでした");
  printWindow.document.title = name || "そらトークの画像";
  printWindow.document.body.style.margin = "0";
  printWindow.document.body.style.display = "grid";
  printWindow.document.body.style.placeItems = "center";
  const image = printWindow.document.createElement("img");
  image.src = url;
  image.alt = name;
  image.style.maxWidth = "100vw";
  image.style.maxHeight = "100vh";
  image.style.objectFit = "contain";
  let printed = false;
  const print = () => {
    if (printed) return;
    printed = true;
    printWindow.focus();
    printWindow.print();
  };
  image.addEventListener("load", print, { once: true });
  image.addEventListener("error", () => printWindow.close(), { once: true });
  printWindow.document.body.appendChild(image);
  printWindow.document.close();
  // Cached images may not emit load in every WebKit version.
  window.setTimeout(print, 800);
}

export function ImageLightbox({ url, name, onClose }: ImageLightboxProps) {
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [onClose]);

  const run = async (action: () => void | Promise<void>, success: string) => {
    try {
      await action();
      toast.success(success);
    } catch {
      toast.error("画像の操作に失敗しました");
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${name}の全画面表示`}
      className="fixed inset-0 z-[100] flex flex-col bg-black/95 p-3 text-white sm:p-5"
      onClick={onClose}
    >
      <div
        className="flex shrink-0 items-center justify-between gap-2"
        onClick={(event) => event.stopPropagation()}
      >
        <p className="min-w-0 truncate text-sm font-medium">{name}</p>
        <div className="flex shrink-0 gap-1">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => void run(() => printImage(url, name), "印刷画面を開きました")}
          >
            <Printer className="mr-1 h-4 w-4" />
            印刷
          </Button>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => void run(() => saveImage(url, name), "画像を保存しました")}
          >
            <Save className="mr-1 h-4 w-4" />
            保存
          </Button>
          <Button
            type="button"
            size="icon"
            variant="secondary"
            aria-label="閉じる"
            onClick={onClose}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center py-3" onClick={onClose}>
        <img
          src={url}
          alt={name}
          className="max-h-full max-w-full cursor-zoom-out object-contain select-none"
          draggable={false}
          onClick={(event) => event.stopPropagation()}
        />
      </div>
      <div className="flex justify-center" onClick={(event) => event.stopPropagation()}>
        <Button
          type="button"
          variant="ghost"
          className="text-white hover:bg-white/10 hover:text-white"
          onClick={() =>
            void run(() => downloadImage(url, name), "画像をファイルとしてダウンロードしました")
          }
        >
          <Download className="mr-1 h-4 w-4" />
          ダウンロード
        </Button>
      </div>
    </div>
  );
}
