import { supabase } from "@/integrations/supabase/client";
import { getPushDeliveryHealth, getPushServerConfiguration } from "@/lib/notify.functions";

export const VAPID_PUBLIC_KEY =
  "BL1BlxdPXR-NOj15DCdGlu9CuGRAhMFD1YBaAUND6ZMIpOqkVzEW6SHzilB4VM64gmqyUBUQIdByPTPWQ13NroU";

export type PushState =
  | "unsupported"
  | "ios-install"
  | "denied"
  | "off"
  | "on"
  | "server-unconfigured"
  | "sync-error"
  | "needs-resubscribe";

function b64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

const VAPID_PUBLIC_BYTES = b64ToBytes(VAPID_PUBLIC_KEY);

/**
 * A subscription made with an older application server key is rejected by the push
 * service, so the server can never deliver to it. Browsers that do not report the
 * key are treated as a match to avoid needless re-subscribing.
 */
function usesCurrentApplicationServerKey(sub: PushSubscription): boolean {
  const key = (
    sub.options as { applicationServerKey?: ArrayBuffer | Uint8Array | null } | undefined
  )?.applicationServerKey;
  if (!key) return true;
  const bytes = new Uint8Array(key as ArrayBuffer);
  if (bytes.length !== VAPID_PUBLIC_BYTES.length) return false;
  return bytes.every((value, index) => value === VAPID_PUBLIC_BYTES[index]);
}

/** Returns a subscription bound to the current VAPID public key, replacing a stale one. */
async function currentSubscription(reg: ServiceWorkerRegistration): Promise<PushSubscription> {
  const existing = await reg.pushManager.getSubscription();
  if (existing && usesCurrentApplicationServerKey(existing)) return existing;
  if (existing) {
    try {
      await existing.unsubscribe();
    } catch (error) {
      console.error("stale push subscription removal failed", error);
    }
  }
  return reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: VAPID_PUBLIC_BYTES,
  });
}

/**
 * The server deletes a subscription that the push service rejects with 404 or 410.
 * Such a subscription can still look valid in the browser, so keep it only when the
 * server still has it; otherwise make a new one with a working endpoint.
 */
async function isRegisteredOnServer(endpoint: string): Promise<boolean> {
  const { data, error } = await supabase
    .from("push_subscriptions")
    .select("id")
    .eq("endpoint", endpoint)
    .maybeSingle();
  if (error) return true;
  return Boolean(data);
}

async function ensureLiveSubscription(reg: ServiceWorkerRegistration): Promise<PushSubscription> {
  const sub = await currentSubscription(reg);
  if (await isRegisteredOnServer(sub.endpoint)) return sub;
  try {
    await sub.unsubscribe();
  } catch (error) {
    console.error("dead push subscription removal failed", error);
  }
  return reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: VAPID_PUBLIC_BYTES,
  });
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
  if (Notification.permission !== "granted") return "off";
  const sub = reg ? await ensureLiveSubscription(reg).catch(() => null) : null;
  if (!sub) return "off";
  try {
    return await stateAfterSave(sub);
  } catch (error) {
    console.error("push subscription sync failed", error);
    return "sync-error";
  }
}

/** Saves the subscription, then reports why the site cannot reach this device. */
async function stateAfterSave(sub: PushSubscription): Promise<PushState> {
  await save(sub);
  if (!(await getPushServerConfiguration()).configured) return "server-unconfigured";
  // A device that failed many times in a row is paused on the server. Only a new
  // subscription clears that, so ask the user to switch notifications off and on.
  const health = await getPushDeliveryHealth({ data: { endpoint: sub.endpoint } }).catch(
    () => null,
  );
  return health?.paused ? "needs-resubscribe" : "on";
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
  return stateAfterSave(await ensureLiveSubscription(reg));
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
