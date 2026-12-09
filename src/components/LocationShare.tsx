import { useState } from "react";
import { ExternalLink, MapPin } from "lucide-react";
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
  const accuracy = Math.round(location.accuracyMeters);
  const url = `https://www.google.com/maps?q=${encodeURIComponent(`${location.latitude},${location.longitude}`)}`;
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="my-1 flex w-full max-w-xs items-center gap-3 rounded-xl border border-primary/20 bg-background p-3 text-left text-foreground shadow-sm transition-colors hover:border-primary/50 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      aria-label={`共有された場所。位置の誤差は約${accuracy}メートルです。地図で見る。緯度${lat}度、経度${lon}度`}
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
        <MapPin className="h-5 w-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center justify-between gap-2">
          <span className="block text-sm font-semibold">共有された場所</span>
          <ExternalLink className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        </span>
        <span className="mt-0.5 block text-xs text-muted-foreground">地図を開いて位置を確認</span>
        <span className="mt-2 block text-xs text-muted-foreground">
          緯度 {lat}° ・ 経度 {lon}°
        </span>
        <span className="mt-1 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
          <span className="text-xs text-muted-foreground">位置の誤差：約{accuracy}m</span>
          <span className="text-xs font-semibold text-primary underline underline-offset-2">
            地図で見る
          </span>
        </span>
      </span>
    </a>
  );
}

export function LocationMessage({ body }: { body: string }) {
  const location = decodeSharedLocation(body);
  return location ? <LocationCard location={location} /> : null;
}
