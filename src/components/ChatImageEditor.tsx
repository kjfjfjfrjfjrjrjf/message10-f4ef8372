import { useEffect, useRef, useState } from "react";
import { FlipHorizontal2, RotateCcw, RotateCw, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const SUPPORTED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
const DEFAULT_MAX_FILE_SIZE_BYTES = 12 * 1024 * 1024;
const MAX_IMAGE_PIXELS = 40_000_000;

type ChatImageEditorProps = {
  /** 編集する画像。対応形式はJPEG、PNG、WebP、GIF（先頭フレームのみ）です。 */
  file: File;
  /** 編集後のPNGファイルを受け取ります。 */
  onSave: (file: File) => void | Promise<void>;
  /** 保存せずにダイアログを閉じるときに呼び出されます。 */
  onCancel: () => void;
  /** 編集結果を使わず、選択した元画像を使うときに呼び出されます。 */
  onUseOriginal?: () => void;
  /** 入力ファイルの上限。既定値は12 MiBです。 */
  maxFileSizeBytes?: number;
};

/**
 * チャット送信前の画像をブラウザー内で編集するダイアログ。
 * 親側で閉じる際はこのコンポーネントをアンマウントしてください。
 */
export function ChatImageEditor({
  file,
  onSave,
  onCancel,
  onUseOriginal,
  maxFileSizeBytes = DEFAULT_MAX_FILE_SIZE_BYTES,
}: ChatImageEditorProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [loadError, setLoadError] = useState("");
  const [editError, setEditError] = useState("");
  const [rotation, setRotation] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [brightness, setBrightness] = useState(100);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setImage(null);
    setLoadError("");
    setEditError("");
    setRotation(0);
    setFlipped(false);
    setBrightness(100);

    if (!SUPPORTED_IMAGE_TYPES.has(file.type)) {
      setLoadError("JPEG、PNG、WebP、GIF形式の画像を選択してください。");
      return;
    }
    if (file.size > maxFileSizeBytes) {
      setLoadError(`画像のサイズは${formatFileSize(maxFileSizeBytes)}以下にしてください。`);
      return;
    }

    let active = true;
    const objectUrl = URL.createObjectURL(file);
    const source = new Image();
    source.onload = () => {
      if (!active) return;
      if (!source.naturalWidth || !source.naturalHeight) {
        setLoadError("画像を読み込めませんでした。");
        return;
      }
      if (source.naturalWidth * source.naturalHeight > MAX_IMAGE_PIXELS) {
        setLoadError("画像の解像度が大きすぎます（最大4,000万画素）。");
        return;
      }
      setImage(source);
    };
    source.onerror = () => {
      if (active) setLoadError("画像を読み込めませんでした。別の画像をお試しください。");
    };
    source.src = objectUrl;

    return () => {
      active = false;
      source.onload = null;
      source.onerror = null;
      URL.revokeObjectURL(objectUrl);
    };
  }, [file, maxFileSizeBytes]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context || !image) return;

    const sideways = rotation % 180 !== 0;
    canvas.width = sideways ? image.naturalHeight : image.naturalWidth;
    canvas.height = sideways ? image.naturalWidth : image.naturalHeight;

    try {
      context.save();
      context.filter = `brightness(${brightness}%)`;
      context.translate(canvas.width / 2, canvas.height / 2);
      context.rotate((rotation * Math.PI) / 180);
      context.scale(flipped ? -1 : 1, 1);
      context.drawImage(image, -image.naturalWidth / 2, -image.naturalHeight / 2);
      context.restore();
      setEditError("");
    } catch {
      context.restore();
      setEditError("画像のプレビューを作成できませんでした。");
    }
  }, [image, rotation, flipped, brightness]);

  const saveEditedImage = async () => {
    const canvas = canvasRef.current;
    if (!canvas || !image || saving) return;
    setSaving(true);
    setEditError("");
    try {
      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((result) => {
          if (result) resolve(result);
          else reject(new Error("画像を書き出せませんでした。"));
        }, "image/png");
      });
      const outputName = `${file.name.replace(/\.[^.]+$/, "") || "image"}-edited.png`;
      await onSave(new File([blob], outputName, { type: "image/png", lastModified: Date.now() }));
    } catch (error) {
      setEditError(error instanceof Error ? error.message : "編集した画像を保存できませんでした。");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="max-h-[92dvh] w-[calc(100%-1.5rem)] max-w-2xl overflow-y-auto sm:w-full">
        <DialogHeader>
          <DialogTitle>画像を編集</DialogTitle>
          <DialogDescription>
            回転、左右反転、明るさを調整してからチャットに送信できます。
          </DialogDescription>
        </DialogHeader>

        <div className="flex min-h-48 max-h-[48dvh] items-center justify-center overflow-hidden rounded-md bg-muted p-3">
          {image ? (
            <canvas
              ref={canvasRef}
              aria-label="編集後の画像プレビュー"
              className="max-h-[44dvh] max-w-full object-contain"
            />
          ) : loadError ? (
            <p role="alert" className="px-4 text-center text-sm text-destructive">
              {loadError}
            </p>
          ) : (
            <p role="status" className="text-sm text-muted-foreground">
              画像を読み込んでいます…
            </p>
          )}
        </div>

        {image && (
          <div className="space-y-4">
            <div className="flex flex-wrap justify-center gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setRotation((value) => (value + 270) % 360)}
                aria-label="左に90度回転"
              >
                <RotateCcw className="mr-2 h-4 w-4" />
                左に90°
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setRotation((value) => (value + 90) % 360)}
                aria-label="右に90度回転"
              >
                <RotateCw className="mr-2 h-4 w-4" />
                右に90°
              </Button>
              <Button
                type="button"
                variant="outline"
                aria-pressed={flipped}
                onClick={() => setFlipped((value) => !value)}
              >
                <FlipHorizontal2 className="mr-2 h-4 w-4" />
                左右反転
              </Button>
            </div>

            <div className="space-y-2">
              <label
                htmlFor="chat-image-brightness"
                className="flex items-center gap-2 text-sm font-medium"
              >
                <Sun className="h-4 w-4" />
                明るさ <span className="text-muted-foreground">{brightness}%</span>
              </label>
              <input
                id="chat-image-brightness"
                type="range"
                min="50"
                max="150"
                step="1"
                value={brightness}
                onChange={(event) => setBrightness(Number(event.currentTarget.value))}
                className="w-full accent-primary"
              />
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>暗く</span>
                <span>明るく</span>
              </div>
            </div>
          </div>
        )}

        {editError && (
          <p role="alert" className="text-sm text-destructive">
            {editError}
          </p>
        )}

        <DialogFooter className="gap-2 sm:gap-2">
          <Button type="button" variant="outline" onClick={onCancel} disabled={saving}>
            キャンセル
          </Button>
          {onUseOriginal && (
            <Button type="button" variant="outline" onClick={onUseOriginal} disabled={saving}>
              元画像を送信
            </Button>
          )}
          <Button
            type="button"
            onClick={() => void saveEditedImage()}
            disabled={!image || Boolean(loadError) || Boolean(editError) || saving}
          >
            {saving ? "保存中…" : "編集した画像を使う"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function formatFileSize(bytes: number) {
  if (bytes % (1024 * 1024) === 0) return `${bytes / (1024 * 1024)} MiB`;
  return `${Math.max(1, Math.floor(bytes / 1024))} KiB`;
}
