import { useCallback, useEffect, useRef, useState } from "react";
import type { IScannerControls } from "@zxing/browser";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

type FriendQrScannerProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRead: (value: string) => void;
};

type ScannerStatus = "idle" | "starting" | "active";

function cameraErrorMessage(error: unknown): string {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") {
    return "カメラがブロックされています。アドレスバーのサイト設定でカメラを許可し、HTTPSのページで再試行してください。";
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return "利用できるカメラが見つかりません。カメラのある端末でお試しください。";
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return "カメラを他のアプリが使用中の可能性があります。他のアプリを閉じて再試行してください。";
  }
  return "カメラを起動できませんでした。サイトのカメラ許可と端末の設定を確認して、もう一度お試しください。";
}

export function FriendQrScanner({ open, onOpenChange, onRead }: FriendQrScannerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const onReadRef = useRef(onRead);
  const controlsRef = useRef<IScannerControls | undefined>(undefined);
  const streamRef = useRef<MediaStream | undefined>(undefined);
  const sessionRef = useRef(0);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<ScannerStatus>("idle");
  const readerModuleRef = useRef<typeof import("@zxing/browser") | null>(null);
  onReadRef.current = onRead;

  const stopCamera = useCallback(() => {
    controlsRef.current?.stop();
    controlsRef.current = undefined;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = undefined;
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setStatus("idle");
    return () => {
      sessionRef.current += 1;
      stopCamera();
    };
  }, [open, stopCamera]);

  async function startCamera() {
    if (status === "starting" || status === "active") return;
    if (!window.isSecureContext) {
      setError("カメラを使うにはHTTPSでこのアプリを開いてください。");
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("このブラウザーではカメラを利用できません。カメラ対応ブラウザーでお試しください。");
      return;
    }

    const videoElement = videoRef.current;
    if (!videoElement) {
      setError("カメラ画面を準備できませんでした。ダイアログを開き直してください。");
      return;
    }

    const session = ++sessionRef.current;
    setError(null);
    setStatus("starting");
    let stream: MediaStream | undefined;
    const readerModulePromise = readerModuleRef.current
      ? Promise.resolve(readerModuleRef.current)
      : import("@zxing/browser");
    void readerModulePromise.catch(() => {});

    try {
      // Request permission directly from the user's button press. This works more
      // reliably in mobile browsers than requesting after an asynchronous import.
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1280 },
          height: { ideal: 720 },
          frameRate: { ideal: 30, max: 30 },
        },
      });
      if (session !== sessionRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      streamRef.current = stream;
      videoElement.srcObject = stream;
      await videoElement.play();

      const browserModule = await readerModulePromise;
      readerModuleRef.current = browserModule;
      const { BrowserMultiFormatReader } = browserModule;
      if (session !== sessionRef.current) return;

      const reader = new BrowserMultiFormatReader();
      const controls = await reader.decodeFromStream(
        stream,
        videoElement,
        (result, _decodeError, next) => {
          if (next) controlsRef.current = next;
          if (!result || session !== sessionRef.current) return;
          const value = result.getText();
          if (!value) return;

          sessionRef.current += 1;
          stopCamera();
          onReadRef.current(value);
          onOpenChange(false);
        },
      );

      if (session !== sessionRef.current) {
        controls.stop();
        return;
      }
      controlsRef.current = controls;
      setStatus("active");
    } catch (caught) {
      if (session !== sessionRef.current) {
        stream?.getTracks().forEach((track) => track.stop());
        return;
      }
      stopCamera();
      setStatus("idle");
      setError(cameraErrorMessage(caught));
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>QRコードを読み取る</DialogTitle>
          <DialogDescription>
            「カメラを起動」を押し、許可を求められたらカメラの使用を許可してください。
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
        <Button type="button" onClick={() => void startCamera()} disabled={status !== "idle"}>
          {status === "starting"
            ? "カメラを起動中…"
            : status === "active"
              ? "カメラ起動中"
              : error
                ? "もう一度起動"
                : "カメラを起動"}
        </Button>
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : (
          <p className="text-center text-sm text-muted-foreground" aria-live="polite">
            {status === "active"
              ? "カメラをQRコードに向けてください"
              : status === "starting"
                ? "ブラウザーのカメラ許可を確認しています…"
                : "カメラ起動後、QRコードを映してください"}
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
