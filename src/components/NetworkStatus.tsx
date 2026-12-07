import { useEffect, useRef, useState } from "react";
import { CheckCircle2, CloudOff } from "lucide-react";

export function NetworkStatus() {
  const [online, setOnline] = useState(true);
  const [restored, setRestored] = useState(false);
  const restoredTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    const onOnline = () => {
      setOnline(true);
      setRestored(true);
      if (restoredTimer.current) window.clearTimeout(restoredTimer.current);
      restoredTimer.current = window.setTimeout(() => {
        setRestored(false);
        restoredTimer.current = undefined;
      }, 3000);
    };
    const onOffline = () => {
      setOnline(false);
      setRestored(false);
      if (restoredTimer.current) window.clearTimeout(restoredTimer.current);
    };
    setOnline(navigator.onLine);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      if (restoredTimer.current) window.clearTimeout(restoredTimer.current);
    };
  }, []);

  if (online && !restored) return null;
  return online ? (
    <div
      role="status"
      className="flex shrink-0 items-center justify-center gap-2 bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white"
      aria-live="polite"
    >
      <CheckCircle2 className="h-3.5 w-3.5" />
      接続が復旧しました
    </div>
  ) : (
    <div
      role="alert"
      className="flex shrink-0 items-center justify-center gap-2 bg-amber-500 px-3 py-1.5 text-xs font-bold text-black"
      aria-live="assertive"
    >
      <CloudOff className="h-3.5 w-3.5" />
      オフラインです。接続が戻ると自動で再試行します
    </div>
  );
}
