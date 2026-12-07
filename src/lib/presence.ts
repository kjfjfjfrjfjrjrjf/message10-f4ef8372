import { useSyncExternalStore } from "react";

/** Who is online right now (user ids), fed by the Realtime presence channel in AppShell. */
let online = new Set<string>();
const listeners = new Set<() => void>();

export function setOnline(ids: Iterable<string>) {
  online = new Set(ids);
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}
const empty = new Set<string>();

export function useOnlineIds(): Set<string> {
  return useSyncExternalStore(
    subscribe,
    () => online,
    () => empty,
  );
}
export function useIsOnline(userId: string | undefined): boolean {
  const ids = useOnlineIds();
  return !!userId && ids.has(userId);
}

type Doc = Pick<Document, "visibilityState" | "addEventListener" | "removeEventListener">;
type Win = Pick<Window, "addEventListener" | "removeEventListener">;

/** Online only while the page is in front: switching tabs/apps or closing the page goes offline, coming back goes online. */
export function watchOnline(doc: Doc, win: Win, goOnline: () => void, goOffline: () => void) {
  const onVis = () => (doc.visibilityState === "visible" ? goOnline() : goOffline());
  const onShow = () => {
    if (doc.visibilityState === "visible") goOnline();
  };
  doc.addEventListener("visibilitychange", onVis);
  win.addEventListener("pagehide", goOffline);
  win.addEventListener("pageshow", onShow);
  return () => {
    doc.removeEventListener("visibilitychange", onVis);
    win.removeEventListener("pagehide", goOffline);
    win.removeEventListener("pageshow", onShow);
  };
}
