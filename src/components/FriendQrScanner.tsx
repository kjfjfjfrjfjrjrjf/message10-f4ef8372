import { useEffect, useRef, useState } from "react";
import type { IScannerControls } from "@zxing/browser";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type FriendQrScannerProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRead: (value: string) => void;
};

export function FriendQrScanner({ open, onOpenChange, onRead }: FriendQrScannerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const onReadRef = useRef(onRead);
  const [error, setError] = useState<string | null>(null);
  onReadRef.current = onRead;

  useEffect(() => {
    if (!open) return;

    let disposed = false;
    let controls: IScannerControls | undefined;
    const videoElement = videoRef.current;
    setError(null);

    if (!videoElement) {
      setError("カメラ画面を準備できませんでした。もう一度お試しください。");
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setError("このブラウザーではカメラを利用できません。10桁のIDを直接入力してください。");
      return;
    }

    void import("@zxing/browser")
      .then(({ BrowserMultiFormatReader }) => {
        if (disposed) return undefined;
        const reader = new BrowserMultiFormatReader();
        return reader.decodeFromVideoDevice(
          undefined,
          videoElement,
          (result, _decodeError, next) => {
            controls = next ?? controls;
            if (!result || disposed) return;
            const value = result.getText();
            if (!value) return;
            disposed = true;
            controls?.stop();
            onReadRef.current(value);
            onOpenChange(false);
          },
        );
      })
      .then((started) => {
        if (!started) return;
        controls = started;
        if (disposed) started.stop();
      })
      .catch(() => {
        if (!disposed) {
          setError(
            "カメラを起動できませんでした。カメラの使用を許可するか、10桁のIDを直接入力してください。",
          );
        }
      });

    return () => {
      disposed = true;
      controls?.stop();
      const stream = videoElement.srcObject;
      if (stream instanceof MediaStream) {
        stream.getTracks().forEach((track) => track.stop());
      }
    };
  }, [open, onOpenChange]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>QRコードを読み取る</DialogTitle>
          <DialogDescription>
            フレンド追加用QRコードをカメラに映してください。読み取り後、ID欄に入力されます。
          </DialogDescription>
        </DialogHeader>
        <div className="overflow-hidden rounded-2xl bg-black">
          <video
            ref={videoRef}
            className="aspect-video w-full object-cover"
            autoPlay
            muted
            playsInline
            aria-label="QRコードリーダーのカメラ映像"
          />
        </div>
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : (
          <p className="text-center text-sm text-muted-foreground" aria-live="polite">
            カメラをQRコードに向けてください
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
