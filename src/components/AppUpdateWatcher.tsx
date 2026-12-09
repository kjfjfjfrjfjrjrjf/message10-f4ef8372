import { useEffect } from "react";
import { APP_VERSION } from "@/lib/app-version";
import {
  APP_UPDATE_CHECK_INTERVAL_MS,
  APP_UPDATE_IDLE_DELAY_MS,
  getAppUpdateRetryDelay,
  isNewerAppVersion,
} from "@/lib/app-update";

const RELOAD_STATE_KEY = "soratalk-app-update-reload";
const EDITABLE_INPUT_TYPES = new Set([
  "button",
  "submit",
  "checkbox",
  "radio",
  "range",
  "color",
  "file",
  "reset",
]);
const ACTIVITY_EVENTS = ["pointerdown", "keydown", "input", "change", "touchstart"] as const;

type ReloadState = { version: string; at: number };

export function AppUpdateWatcher() {
  useEffect(() => {
    if (import.meta.env.DEV) return;

    let disposed = false;
    let pendingVersion: string | undefined;
    let lastActivityAt = Date.now();
    let reloadTimer: number | undefined;

    const hasFocusedEditor = () => {
      const element = document.activeElement;
      if (!(element instanceof HTMLElement)) return false;
      if (element.isContentEditable || element.matches("textarea, select")) return true;
      if (!element.matches("input")) return false;
      return !EDITABLE_INPUT_TYPES.has((element as HTMLInputElement).type);
    };

    const shouldDeferReload = () =>
      document.visibilityState !== "visible" ||
      /^\/call(?:\/|$)/.test(window.location.pathname) ||
      hasFocusedEditor() ||
      Boolean(document.querySelector('[role="dialog"], [role="alertdialog"]'));

    const scheduleReload = () => {
      if (disposed || !pendingVersion || shouldDeferReload()) return;
      window.clearTimeout(reloadTimer);
      const idleRemaining = Math.max(0, APP_UPDATE_IDLE_DELAY_MS - (Date.now() - lastActivityAt));
      reloadTimer = window.setTimeout(() => {
        if (disposed || !pendingVersion || shouldDeferReload()) return;
        if (Date.now() - lastActivityAt < APP_UPDATE_IDLE_DELAY_MS) {
          scheduleReload();
          return;
        }

        try {
          const rawState = sessionStorage.getItem(RELOAD_STATE_KEY);
          const previous = rawState ? (JSON.parse(rawState) as ReloadState) : null;
          const retryDelay = getAppUpdateRetryDelay(previous, pendingVersion, Date.now());
          if (retryDelay > 0) {
            reloadTimer = window.setTimeout(() => scheduleReload(), retryDelay);
            return;
          }
          sessionStorage.setItem(
            RELOAD_STATE_KEY,
            JSON.stringify({ version: pendingVersion, at: Date.now() } satisfies ReloadState),
          );
        } catch {
          // Storage can be disabled; the version comparison still prevents normal reload loops.
        }
        window.location.reload();
      }, idleRemaining + 250);
    };

    const onActivity = () => {
      lastActivityAt = Date.now();
      if (pendingVersion) scheduleReload();
    };
    const onFocusChange = () => {
      if (pendingVersion) scheduleReload();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") void checkForUpdate();
      if (pendingVersion) scheduleReload();
    };

    async function checkForUpdate() {
      if (disposed || document.visibilityState !== "visible") return;
      try {
        const response = await fetch("/api/version", {
          cache: "no-store",
          headers: { "Cache-Control": "no-cache" },
        });
        if (!response.ok) return;
        const data: unknown = await response.json();
        if (
          typeof data !== "object" ||
          data === null ||
          !("version" in data) ||
          typeof data.version !== "string" ||
          !isNewerAppVersion(data.version, APP_VERSION)
        )
          return;
        pendingVersion = data.version;
        scheduleReload();
      } catch {
        // Retry on the next interval or when the app becomes visible again.
      }
    }

    const interval = window.setInterval(() => void checkForUpdate(), APP_UPDATE_CHECK_INTERVAL_MS);
    void checkForUpdate();
    document.addEventListener("visibilitychange", onVisibilityChange);
    document.addEventListener("focusin", onFocusChange);
    document.addEventListener("focusout", onFocusChange);
    for (const eventName of ACTIVITY_EVENTS) {
      document.addEventListener(eventName, onActivity, { passive: true });
    }
    window.addEventListener("focus", onVisibilityChange);

    return () => {
      disposed = true;
      window.clearInterval(interval);
      window.clearTimeout(reloadTimer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      document.removeEventListener("focusin", onFocusChange);
      document.removeEventListener("focusout", onFocusChange);
      for (const eventName of ACTIVITY_EVENTS) {
        document.removeEventListener(eventName, onActivity);
      }
      window.removeEventListener("focus", onVisibilityChange);
    };
  }, []);

  return null;
}
