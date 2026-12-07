import { useState } from "react";
import { MapPin } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { decodeSharedLocation, encodeSharedLocation, type SharedLocation } from "@/lib/chat-events";

export function ShareLocationButton({
  onShare,
  disabled = false,
}: {
  onShare: (body: string) => Promise<unknown> | unknown;
  disabled?: boolean;
}) {
  const [busy, setBusy] = useState(false);

  function share() {
    if (!navigator.geolocation || !window.isSecureContext) {
      toast.error("位置共有にはHTTPS接続と位置情報に対応したブラウザーが必要です");
      return;
    }
    setBusy(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const body = encodeSharedLocation({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracyMeters: position.coords.accuracy,
        });
        if (!body) {
          setBusy(false);
          toast.error("位置情報を作成できませんでした");
          return;
        }
        Promise.resolve(onShare(body))
          .then((result) => {
            if (result === false) throw new Error("位置情報を送信できませんでした");
            toast.success("位置情報を共有しました");
          })
          .catch(() => toast.error("位置情報を送信できませんでした"))
          .finally(() => setBusy(false));
      },
      (error) => {
        setBusy(false);
        toast.error(
          error.code === error.PERMISSION_DENIED
            ? "位置情報の利用を許可してください"
            : "現在地を取得できませんでした。位置情報の設定を確認してください",
        );
      },
      { enableHighAccuracy: false, timeout: 15_000, maximumAge: 60_000 },
    );
  }

  return (
    <Button
      type="button"
      size="icon"
      variant="ghost"
      aria-label="現在地を共有"
      title="現在地を共有"
      disabled={disabled || busy}
      onClick={share}
    >
      <MapPin className="h-4 w-4" />
    </Button>
  );
}

export function LocationCard({ location }: { location: SharedLocation }) {
  const lat = location.latitude.toFixed(5);
  const lon = location.longitude.toFixed(5);
  const url = `https://www.google.com/maps?q=${encodeURIComponent(`${location.latitude},${location.longitude}`)}`;
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="my-1 flex min-w-52 items-center gap-3 rounded-xl border bg-background/70 p-3 text-left hover:bg-background"
      aria-label={`共有された位置情報、緯度 ${lat}、経度 ${lon}。地図を開く`}
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
        <MapPin className="h-5 w-5" />
      </span>
      <span className="min-w-0">
        <span className="block font-semibold">位置情報</span>
        <span className="block text-xs text-muted-foreground">
          {lat}, {lon}
        </span>
        <span className="block text-xs text-muted-foreground">
          精度 約{Math.round(location.accuracyMeters)}m・地図を開く
        </span>
      </span>
    </a>
  );
}

export function LocationMessage({ body }: { body: string }) {
  const location = decodeSharedLocation(body);
  return location ? <LocationCard location={location} /> : null;
}
