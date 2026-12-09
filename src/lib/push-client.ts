import { supabase } from "@/integrations/supabase/client";
import { getPushServerConfiguration } from "@/lib/notify.functions";

export const VAPID_PUBLIC_KEY =
  "BL1BlxdPXR-NOj15DCdGlu9CuGRAhMFD1YBaAUND6ZMIpOqkVzEW6SHzilB4VM64gmqyUBUQIdByPTPWQ13NroU";

export type PushState =
  "unsupported" | "ios-install" | "denied" | "off" | "on" | "server-unconfigured" | "sync-error";

function b64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function isIos() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}
function isStandalone() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

export async function getPushState(): Promise<PushState> {
  if (
    !("serviceWorker" in navigator) ||
    !("PushManager" in window) ||
    !("Notification" in window)
  ) {
    return isIos() && !isStandalone() ? "ios-install" : "unsupported";
  }
  if (Notification.permission === "denied") return "denied";
  const reg = await navigator.serviceWorker.getRegistration("/push-sw.js");
  const sub = await reg?.pushManager.getSubscription();
  if (!sub || Notification.permission !== "granted") return "off";
  try {
    await save(sub);
    return (await getPushServerConfiguration()).configured ? "on" : "server-unconfigured";
  } catch (error) {
    console.error("push subscription sync failed", error);
    return "sync-error";
  }
}

async function save(sub: PushSubscription) {
  const j = sub.toJSON();
  const endpoint = j.endpoint;
  const p256dh = j.keys?.["p256dh"];
  const auth = j.keys?.["auth"];
  if (!endpoint || !p256dh || !auth) throw new Error("Incomplete push subscription");
  const { error } = await supabase.rpc("save_push_subscription", {
    _endpoint: endpoint,
    _p256dh: p256dh,
    _auth: auth,
  });
  if (error) throw new Error(error.message);
}

export async function enablePush(): Promise<PushState> {
  const perm = await Notification.requestPermission();
  if (perm !== "granted") return perm === "denied" ? "denied" : "off";
  const reg = await navigator.serviceWorker.register("/push-sw.js", { scope: "/" });
  await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub)
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: b64ToBytes(VAPID_PUBLIC_KEY),
    });
  await save(sub);
  return (await getPushServerConfiguration()).configured ? "on" : "server-unconfigured";
}

export async function disablePush(): Promise<PushState> {
  const reg = await navigator.serviceWorker.getRegistration("/push-sw.js");
  const sub = await reg?.pushManager.getSubscription();
  if (sub) {
    await supabase.from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
    await sub.unsubscribe();
  }
  return "off";
}
