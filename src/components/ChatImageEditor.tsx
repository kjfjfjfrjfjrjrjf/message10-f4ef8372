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
const MOSAIC_BLOCK_SIZE = 14;
const MOSAIC_BRUSH_SIZE_CSS_PX = 24;

type Point = { x: number; y: number };
type MosaicStroke = { points: Point[]; width: number };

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
  const drawingPointerId = useRef<number | null>(null);
  const activeStrokeRef = useRef<MosaicStroke | null>(null);
  const keyboardPositionRef = useRef<Point>({ x: 0.5, y: 0.5 });
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [loadError, setLoadError] = useState("");
  const [editError, setEditError] = useState("");
  const [rotation, setRotation] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [brightness, setBrightness] = useState(100);
  const [mosaicStrokes, setMosaicStrokes] = useState<MosaicStroke[]>([]);
  const [activeStroke, setActiveStroke] = useState<MosaicStroke | null>(null);
  const [mosaicMode, setMosaicMode] = useState(false);
  const [keyboardPositionLabel, setKeyboardPositionLabel] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setImage(null);
    setLoadError("");
    setEditError("");
    setRotation(0);
    setFlipped(false);
    setBrightness(100);
    setMosaicStrokes([]);
    setActiveStroke(null);
    activeStrokeRef.current = null;
    setMosaicMode(false);
    keyboardPositionRef.current = { x: 0.5, y: 0.5 };
    setKeyboardPositionLabel("");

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

      const strokes = activeStroke ? [...mosaicStrokes, activeStroke] : mosaicStrokes;
      if (strokes.length > 0) {
        drawMosaic(context, canvas, image, strokes, rotation, flipped);
      }
      setEditError("");
    } catch {
      context.restore();
      setEditError("画像のプレビューを作成できませんでした。");
    }
  }, [image, rotation, flipped, brightness, mosaicStrokes, activeStroke]);

  const handleCanvasPointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!mosaicMode || !canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const previewPoint = {
      x: ((event.clientX - rect.left) / rect.width) * canvas.width,
      y: ((event.clientY - rect.top) / rect.height) * canvas.height,
    };
    const point = previewToImagePoint(previewPoint, canvas, image!, rotation, flipped);
    const stroke = {
      points: [point],
      width: (MOSAIC_BRUSH_SIZE_CSS_PX * canvas.width) / rect.width,
    };
    drawingPointerId.current = event.pointerId;
    activeStrokeRef.current = stroke;
    setActiveStroke(stroke);
    canvas.setPointerCapture?.(event.pointerId);
    event.preventDefault();
  };

  const handleCanvasPointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (drawingPointerId.current !== event.pointerId || !canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const previewPoint = {
      x: Math.max(
        0,
        Math.min(canvas.width, ((event.clientX - rect.left) / rect.width) * canvas.width),
      ),
      y: Math.max(
        0,
        Math.min(canvas.height, ((event.clientY - rect.top) / rect.height) * canvas.height),
      ),
    };
    const point = previewToImagePoint(previewPoint, canvas, image!, rotation, flipped);
    const stroke = activeStrokeRef.current;
    if (stroke) {
      const nextStroke = { ...stroke, points: [...stroke.points, point] };
      activeStrokeRef.current = nextStroke;
      setActiveStroke(nextStroke);
    }
    event.preventDefault();
  };

  const finishMosaicStroke = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (drawingPointerId.current !== event.pointerId) return;
    drawingPointerId.current = null;
    const stroke = activeStrokeRef.current;
    if (stroke) setMosaicStrokes((strokes) => [...strokes, stroke]);
    activeStrokeRef.current = null;
    setActiveStroke(null);
  };

  const handleCanvasKeyDown = (event: React.KeyboardEvent<HTMLCanvasElement>) => {
    if (!mosaicMode || !canvasRef.current || !image) return;
    const position = keyboardPositionRef.current;
    const step = event.shiftKey ? 0.1 : 0.02;
    const nextPosition = { ...position };
    if (event.key === "ArrowLeft") nextPosition.x = Math.max(0, position.x - step);
    else if (event.key === "ArrowRight") nextPosition.x = Math.min(1, position.x + step);
    else if (event.key === "ArrowUp") nextPosition.y = Math.max(0, position.y - step);
    else if (event.key === "ArrowDown") nextPosition.y = Math.min(1, position.y + step);
    else if (event.key === "Enter" || event.key === " ") {
      const canvas = canvasRef.current;
      const previewPoint = { x: position.x * canvas.width, y: position.y * canvas.height };
      const point = previewToImagePoint(previewPoint, canvas, image, rotation, flipped);
      const rect = canvas.getBoundingClientRect();
      const width = rect.width
        ? (MOSAIC_BRUSH_SIZE_CSS_PX * canvas.width) / rect.width
        : MOSAIC_BRUSH_SIZE_CSS_PX;
      setMosaicStrokes((strokes) => [...strokes, { points: [point], width }]);
      setKeyboardPositionLabel(
        `モザイクを追加しました。位置 ${Math.round(position.x * 100)}%、${Math.round(position.y * 100)}%。`,
      );
      event.preventDefault();
      return;
    } else return;

    keyboardPositionRef.current = nextPosition;
    setKeyboardPositionLabel(
      `モザイク位置 ${Math.round(nextPosition.x * 100)}%、${Math.round(nextPosition.y * 100)}%。EnterまたはSpaceで追加できます。`,
    );
    event.preventDefault();
  };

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
              aria-label={
                mosaicMode
                  ? "編集後の画像プレビュー。ドラッグして塗るか、矢印キーで位置を動かしEnterまたはSpaceでモザイクを追加します。"
                  : "編集後の画像プレビュー"
              }
              tabIndex={0}
              className={`max-h-[44dvh] max-w-full object-contain ${mosaicMode ? "cursor-crosshair touch-none" : ""}`}
              onPointerDown={handleCanvasPointerDown}
              onPointerMove={handleCanvasPointerMove}
              onPointerUp={finishMosaicStroke}
              onPointerCancel={finishMosaicStroke}
              onKeyDown={handleCanvasKeyDown}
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

            <div
              className="flex flex-wrap items-center justify-center gap-2"
              role="group"
              aria-label="モザイク編集"
            >
              <Button
                type="button"
                variant={mosaicMode ? "default" : "outline"}
                aria-pressed={mosaicMode}
                aria-label="モザイクを塗る"
                onClick={() => setMosaicMode((enabled) => !enabled)}
              >
                {mosaicMode ? "モザイクを塗る（選択中）" : "モザイクを塗る"}
              </Button>
              <Button
                type="button"
                variant="outline"
                aria-label="最後のモザイク操作を元に戻す"
                onClick={() => setMosaicStrokes((strokes) => strokes.slice(0, -1))}
                disabled={mosaicStrokes.length === 0}
              >
                <RotateCcw className="mr-2 h-4 w-4" />
                元に戻す
              </Button>
              <Button
                type="button"
                variant="outline"
                aria-label="モザイクをすべて消去"
                onClick={() => {
                  setMosaicStrokes([]);
                  activeStrokeRef.current = null;
                  setActiveStroke(null);
                }}
                disabled={mosaicStrokes.length === 0 && !activeStroke}
              >
                モザイクを全消去
              </Button>
              <p className="w-full text-center text-xs text-muted-foreground" aria-live="polite">
                {keyboardPositionLabel ||
                  (mosaicMode
                    ? "画像上をドラッグしてモザイクを塗ります。"
                    : "モザイクを塗るボタンを選んでから画像をなぞってください。")}
              </p>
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

function previewToImagePoint(
  point: Point,
  canvas: HTMLCanvasElement,
  image: HTMLImageElement,
  rotation: number,
  flipped: boolean,
): Point {
  const radians = (rotation * Math.PI) / 180;
  const x = point.x - canvas.width / 2;
  const y = point.y - canvas.height / 2;
  const unrotatedX = x * Math.cos(radians) + y * Math.sin(radians);
  const unrotatedY = -x * Math.sin(radians) + y * Math.cos(radians);
  return {
    x: (flipped ? -unrotatedX : unrotatedX) + image.naturalWidth / 2,
    y: unrotatedY + image.naturalHeight / 2,
  };
}

function drawMosaic(
  context: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  image: HTMLImageElement,
  strokes: MosaicStroke[],
  rotation: number,
  flipped: boolean,
) {
  const mosaicCanvas = document.createElement("canvas");
  mosaicCanvas.width = Math.max(1, Math.ceil(canvas.width / MOSAIC_BLOCK_SIZE));
  mosaicCanvas.height = Math.max(1, Math.ceil(canvas.height / MOSAIC_BLOCK_SIZE));
  const mosaicContext = mosaicCanvas.getContext("2d");
  if (!mosaicContext) throw new Error("モザイクを作成できませんでした。");
  mosaicContext.drawImage(canvas, 0, 0, mosaicCanvas.width, mosaicCanvas.height);

  context.save();
  context.translate(canvas.width / 2, canvas.height / 2);
  context.rotate((rotation * Math.PI) / 180);
  context.scale(flipped ? -1 : 1, 1);
  context.translate(-image.naturalWidth / 2, -image.naturalHeight / 2);
  context.beginPath();
  for (const stroke of strokes) {
    const firstPoint = stroke.points[0];
    if (!firstPoint) continue;
    const radius = stroke.width / 2;
    const addBrushDab = (point: Point) => {
      context.moveTo(point.x + radius, point.y);
      context.arc(point.x, point.y, radius, 0, Math.PI * 2);
    };
    addBrushDab(firstPoint);
    for (let index = 1; index < stroke.points.length; index += 1) {
      const previous = stroke.points[index - 1]!;
      const next = stroke.points[index]!;
      const distance = Math.hypot(next.x - previous.x, next.y - previous.y);
      const steps = Math.max(1, Math.ceil(distance / Math.max(1, radius / 2)));
      for (let step = 1; step <= steps; step += 1) {
        const progress = step / steps;
        addBrushDab({
          x: previous.x + (next.x - previous.x) * progress,
          y: previous.y + (next.y - previous.y) * progress,
        });
      }
    }
  }
  context.clip();
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.imageSmoothingEnabled = false;
  context.drawImage(mosaicCanvas, 0, 0, canvas.width, canvas.height);
  context.restore();
}
