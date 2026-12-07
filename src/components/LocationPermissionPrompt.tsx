import { useEffect, useState } from "react";
import { MapPin } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

type LocationPermissionState = "checking" | "prompt" | "granted" | "denied" | "unsupported";

/** Stays visible in chat until this browser has granted location access. */
export function LocationPermissionPrompt() {
  const [permission, setPermission] = useState<LocationPermissionState>("checking");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    let permissionStatus: PermissionStatus | undefined;

    const updateFromPermission = (state: PermissionState) => {
      if (!active) return;
      setPermission(state === "granted" ? "granted" : state === "denied" ? "denied" : "prompt");
    };

    const refreshPermission = async () => {
      if (!window.isSecureContext || !navigator.geolocation) {
        if (active) setPermission("unsupported");
        return;
      }
      if (!navigator.permissions?.query) {
        if (active) setPermission("prompt");
        return;
      }
      try {
        if (permissionStatus) permissionStatus.onchange = null;
        const nextStatus = await navigator.permissions.query({ name: "geolocation" });
        if (!active) return;
        permissionStatus = nextStatus;
        updateFromPermission(nextStatus.state);
        nextStatus.onchange = () => updateFromPermission(nextStatus.state);
      } catch {
        if (active) setPermission("prompt");
      }
    };

    const refreshOnFocus = () => void refreshPermission();
    void refreshPermission();
    window.addEventListener("focus", refreshOnFocus);
    document.addEventListener("visibilitychange", refreshOnFocus);
    return () => {
      active = false;
      if (permissionStatus) permissionStatus.onchange = null;
      window.removeEventListener("focus", refreshOnFocus);
      document.removeEventListener("visibilitychange", refreshOnFocus);
    };
  }, []);

  function allowLocation() {
    if (!window.isSecureContext || !navigator.geolocation) {
      setPermission("unsupported");
      return;
    }
    setBusy(true);
    try {
      navigator.geolocation.getCurrentPosition(
        () => {
          setBusy(false);
          setPermission("granted");
          toast.success(
            "位置情報を許可しました。共有はトークで位置ボタンを押したときだけ行われます",
          );
        },
        (error) => {
          setBusy(false);
          if (error.code === error.PERMISSION_DENIED) {
            setPermission("denied");
            toast.error(
              "位置情報がブロックされています。ブラウザーのサイト設定から許可してください",
            );
            return;
          }
          toast.error(
            "現在地を確認できませんでした。位置情報の設定と端末の位置サービスを確認してください",
          );
        },
        { enableHighAccuracy: false, timeout: 15_000, maximumAge: 60_000 },
      );
    } catch {
      setBusy(false);
      toast.error("このブラウザーでは位置情報を確認できませんでした");
    }
  }

  if (permission === "checking" || permission === "granted") return null;

  const unsupported = permission === "unsupported";
  const denied = permission === "denied";
  return (
    <section
      role="status"
      aria-label="位置情報の許可"
      className="mx-3 mt-2 flex shrink-0 flex-col gap-3 rounded-2xl border border-primary/20 bg-primary/5 p-3 sm:flex-row sm:items-center"
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-secondary text-primary">
        <MapPin className="h-5 w-5" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-semibold">
          {unsupported
            ? "この環境では位置共有を利用できません"
            : denied
              ? "位置情報がブロックされています"
              : "位置情報を許可しますか？"}
        </p>
        <p className="text-sm text-muted-foreground">
          {unsupported
            ? "位置共有にはHTTPS接続と位置情報に対応したブラウザーが必要です。対応ブラウザーで開いてください。"
            : denied
              ? "ブラウザーのサイト設定で位置情報を許可してください。許可後、このトークを開き直すと案内が消えます。"
              : "許可するまではこの案内が表示されます。許可しても座標は送信されず、実際の共有はトークの位置ボタンを押したときだけ行われます。"}
        </p>
      </div>
      {!unsupported && (
        <Button
          type="button"
          className="shrink-0 rounded-full"
          disabled={busy}
          onClick={allowLocation}
        >
          {busy ? "確認しています…" : denied ? "許可状態を再確認" : "許可する"}
        </Button>
      )}
    </section>
  );
}
