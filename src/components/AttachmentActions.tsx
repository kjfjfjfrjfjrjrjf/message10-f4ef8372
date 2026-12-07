import { Copy, Download, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

async function fetchImage(url: string) {
  const response = await fetch(url);
  if (!response.ok) throw new Error("画像を取得できませんでした");
  return response.blob();
}

function downloadBlob(blob: Blob, name: string) {
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = name || "soratalk-photo";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

export function AttachmentActions({ url, name }: { url: string; name: string }) {
  async function copyPhoto() {
    try {
      const blob = await fetchImage(url);
      if (navigator.clipboard?.write && typeof ClipboardItem !== "undefined") {
        await navigator.clipboard.write([new ClipboardItem({ [blob.type || "image/png"]: blob })]);
        toast.success("写真をコピーしました");
        return;
      }
      await navigator.clipboard?.writeText(url);
      toast.success("写真のURLをコピーしました");
    } catch {
      try {
        await navigator.clipboard?.writeText(url);
        toast.success("写真のURLをコピーしました");
      } catch {
        toast.error("写真をコピーできませんでした");
      }
    }
  }

  async function savePhoto() {
    try {
      const blob = await fetchImage(url);
      if (navigator.share && typeof File !== "undefined") {
        const file = new File([blob], name || "soratalk-photo", { type: blob.type || "image/png" });
        if (navigator.canShare?.({ files: [file] })) {
          await navigator.share({ files: [file], title: name || "そらトークの写真" });
          toast.success("写真を保存する画面を開きました");
          return;
        }
      }
      downloadBlob(blob, name || "soratalk-photo");
      toast.success("写真を保存しました");
    } catch {
      toast.error("写真を保存できませんでした");
    }
  }

  function downloadPhoto() {
    const link = document.createElement("a");
    link.href = url;
    link.download = name || "soratalk-photo";
    link.target = "_blank";
    link.rel = "noreferrer";
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  return (
    <div className="mt-1 flex flex-wrap gap-1" aria-label="写真の操作">
      <Button type="button" size="sm" variant="secondary" className="h-7 gap-1 px-2 text-xs" onClick={() => void copyPhoto()}>
        <Copy className="h-3.5 w-3.5" />コピー
      </Button>
      <Button type="button" size="sm" variant="secondary" className="h-7 gap-1 px-2 text-xs" onClick={() => void savePhoto()}>
        <Save className="h-3.5 w-3.5" />保存
      </Button>
      <Button type="button" size="sm" variant="secondary" className="h-7 gap-1 px-2 text-xs" onClick={downloadPhoto}>
        <Download className="h-3.5 w-3.5" />ダウンロード
      </Button>
    </div>
  );
}
