import { buildPushHTTPRequest } from "@pushforge/builder";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { displayMentionText, mentionedUserIds } from "@/lib/group-mentions";
import { isQuietHoursNow, type QuietHours } from "@/lib/quiet-hours";
import type { SupabaseClient } from "@supabase/supabase-js";
// Untyped: optional push tables/columns may be missing; code falls back at runtime.
const db = supabaseAdmin as unknown as SupabaseClient;

export type PushCategory = "messages" | "calls" | "friend_requests";
export type PushPayload = {
  title: string;
  body: string;
  url: string;
  tag: string;
  badge?: number;
  id?: string;
  kind?: "message" | "group_message";
  senderId?: string;
  groupId?: string;
};

/**
 * How long the push service keeps an undelivered notification, per category.
 * The application no longer imposes a four-week limit on messages or friend
 * requests. Individual push services may still apply their own provider limits.
 */
export const PUSH_TTL_SECONDS: Record<PushCategory, number> = {
  messages: 2_147_483_647,
  calls: 60,
  friend_requests: 2_147_483_647,
};

/** After this many failures in a row, a device is paused until it subscribes again. */
export const MAX_CONSECUTIVE_FAILURES = 5;

const DEVICE_STATUS_TABLE = "push_device_status";

// The status table arrives with a database migration. Until it is applied, pushing
// must keep working without pause tracking, and the log must say so once.
let deviceStatusUnavailable = false;

function isMissingTable(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  return (
    error.code === "42P01" ||
    error.code === "42883" ||
    error.code === "PGRST202" ||
    /does not exist|Could not find the function/i.test(error.message ?? "")
  );
}

function reportDeviceStatusError(error: { code?: string; message?: string }) {
  if (deviceStatusUnavailable) return;
  if (isMissingTable(error)) {
    deviceStatusUnavailable = true;
    console.error("push device status table missing; pause tracking is off", error.message);
    return;
  }
  console.error("push device status write failed", error.message);
}

let sendsSincePrune = 0;
const PRUNE_EVERY = 200;
const CLAIM_RETENTION_DAYS = 30;

/** Rare cleanup of old dedupe rows, so push_sent stays small. */
async function pruneOldClaims() {
  sendsSincePrune += 1;
  if (sendsSincePrune < PRUNE_EVERY) return;
  sendsSincePrune = 0;
  const cutoff = new Date(Date.now() - CLAIM_RETENTION_DAYS * 86400_000).toISOString();
  const { error } = await db.from("push_sent").delete().lt("created_at", cutoff);
  if (error) console.error("push claim cleanup failed", error.message);
}

/** Consecutive failures of one saved subscription. Zero when unknown. */
async function deviceFailureCount(subId: string): Promise<number> {
  if (deviceStatusUnavailable) return 0;
  const { data, error } = await db
    .from(DEVICE_STATUS_TABLE)
    .select("consecutive_failures")
    .eq("subscription_id", subId)
    .maybeSingle();
  if (error) {
    reportDeviceStatusError(error);
    return 0;
  }
  return Number(data?.consecutive_failures ?? 0) || 0;
}

/** Remembers the last successful delivery of a device and clears its failure count. */
async function recordSuccess(subId: string, userId: string) {
  if (deviceStatusUnavailable) return;
  const { error } = await db.from(DEVICE_STATUS_TABLE).upsert(
    {
      subscription_id: subId,
      user_id: userId,
      consecutive_failures: 0,
      last_error_status: null,
      last_error_at: null,
      last_success_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
    { onConflict: "subscription_id" },
  );
  if (error) reportDeviceStatusError(error);
}

/** Counts one more failure for a device and warns once it is paused. */
async function recordFailure(subId: string, userId: string, status: number | null) {
  if (deviceStatusUnavailable) return;
  const { data, error } = await db.rpc("record_push_failure", {
    _subscription_id: subId,
    _user_id: userId,
    _error_status: status,
  });
  if (error) {
    reportDeviceStatusError(error);
    return;
  }
  const count = Number(data) || 0;
  if (count >= MAX_CONSECUTIVE_FAILURES)
    console.error("push device paused after repeated failures", subId, count, status);
}

type Device = { id: string; endpoint: string; p256dh: string; auth: string };
type DeliveryOutcome =
  { outcome: "sent" } | { outcome: "gone" } | { outcome: "failed"; status: number | null };

/** Sends one payload to one device. Retries once on a network or server error. */
const PUSH_HOSTS = [
  "fcm.googleapis.com",
  "android.googleapis.com",
  "updates.push.services.mozilla.com",
  "push.services.mozilla.com",
  "web.push.apple.com",
  "notify.windows.com",
];

/** Only real browser push services may be contacted, so a saved address cannot point the server at other sites. */
export function isAllowedPushEndpoint(raw: string): boolean {
  if (/[\\\s]/.test(raw)) return false;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return false;
  const host = url.hostname.toLowerCase();
  return PUSH_HOSTS.some((h) => host === h || host.endsWith("." + h)) || host.endsWith(".push.apple.com");
}

async function deliverToDevice(opts: {
  sub: Device;
  jwk: string;
  payload: PushPayload & { silent?: boolean; badge?: number };
  ttl: number;
  urgency: "normal" | "high";
}): Promise<DeliveryOutcome> {
  let lastStatus: number | null = null;
  if (!isAllowedPushEndpoint(opts.sub.endpoint)) return { outcome: "failed", status: null };
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const { endpoint, headers, body } = await buildPushHTTPRequest({
        privateJWK: opts.jwk,
        subscription: {
          endpoint: opts.sub.endpoint,
          keys: { p256dh: opts.sub.p256dh, auth: opts.sub.auth },
        },
        message: {
          payload: opts.payload,
          adminContact: "mailto:notify@soratalk.app",
          options: { ttl: opts.ttl, urgency: opts.urgency },
        },
      });
      if (!isAllowedPushEndpoint(endpoint)) return { outcome: "failed", status: null };
      const res = await fetch(endpoint, { method: "POST", headers, body, redirect: "manual" });
      if (res.status === 404 || res.status === 410) {
        // The push service says this device is gone. Drop the row so the next send
        // does not repeat the same failure; the app makes a new subscription.
        const { error } = await db
          .from("push_subscriptions")
          .delete()
          .eq("id", opts.sub.id);
        if (error) console.error("push subscription removal failed", error.message);
        else console.warn("push subscription removed", res.status, opts.sub.id);
        return { outcome: "gone" };
      }
      if (res.ok) return { outcome: "sent" };
      // The push service explains key mismatches and expiry here; without it a
      // silent failure looks the same as a working setup.
      const detail = typeof res.text === "function" ? await res.text().catch(() => "") : "";
      console.error("push failed", res.status, detail.slice(0, 300));
      lastStatus = res.status;
      // Only a server-side fault is worth a retry; a rejected request repeats itself.
      if (res.status < 500) return { outcome: "failed", status: res.status };
    } catch (e) {
      console.error("push error", e);
      lastStatus = null;
    }
    if (attempt === 0) await new Promise((resolve) => setTimeout(resolve, 1500));
  }
  return { outcome: "failed", status: lastStatus };
}

/** Consecutive failures of one saved subscription, and whether it is paused. */
export async function deviceDeliveryHealth(userId: string, endpoint: string) {
  const { data: sub } = await db
    .from("push_subscriptions")
    .select("id")
    .eq("user_id", userId)
    .eq("endpoint", endpoint)
    .maybeSingle();
  if (!sub) return { failures: 0, paused: false };
  const failures = await deviceFailureCount(sub.id);
  return { failures, paused: failures >= MAX_CONSECUTIVE_FAILURES };
}

/** Sends one test notification to every device of a user. Ignores quiet hours. */
export async function sendTestPushToUser(
  userId: string,
): Promise<{ sent: number; failed: number; removed: number }> {
  const jwk = process.env["VAPID_PRIVATE_JWK"];
  if (!jwk) return { sent: 0, failed: 0, removed: 0 };
  const { data: subs, error } = await db
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth")
    .eq("user_id", userId);
  if (error || !subs?.length) return { sent: 0, failed: 0, removed: 0 };

  const result = { sent: 0, failed: 0, removed: 0 };
  for (const sub of subs) {
    const outcome = await deliverToDevice({
      sub,
      jwk,
      payload: {
        title: "そらトーク",
        body: "テスト通知です。この通知が見えたら、通知は動いています。",
        url: "/settings",
        tag: "test-notification",
      },
      ttl: 300,
      urgency: "normal",
    });
    if (outcome.outcome === "sent") {
      result.sent++;
      await recordSuccess(sub.id, userId);
    } else if (outcome.outcome === "gone") result.removed++;
    else {
      result.failed++;
      await recordFailure(sub.id, userId, outcome.status);
    }
  }
  return result;
}

/**
 * Sends a push notification to every device of `userId`, honouring their
 * notification settings and per-friend mutes. Successful device deliveries
 * are deduplicated; failed devices remain retryable.
 */
export async function sendPushToUser(opts: {
  userId: string;
  fromUserId: string | null;
  category: PushCategory;
  payload: PushPayload;
  dedupeKey: string;
  urgency?: "normal" | "high";
}): Promise<number> {
  const jwk = process.env["VAPID_PRIVATE_JWK"];
  if (!jwk) {
    console.error("VAPID_PRIVATE_JWK missing");
    return 0;
  }

  const { data: settings, error: settingsError } = await db
    .from("notification_settings")
    .select("*")
    .eq("user_id", opts.userId)
    .maybeSingle();
  if (settingsError) return 0;
  if (settings && settings[opts.category] === false) return 0;
  if (
    settings?.quiet_hours_enabled &&
    isQuietHoursNow(
      {
        enabled: true,
        start: settings.quiet_hours_start,
        end: settings.quiet_hours_end,
        days: settings.quiet_hours_days as number[],
      } satisfies QuietHours,
      new Date(),
      settings.quiet_hours_timezone,
    )
  )
    return 0;
  if (opts.fromUserId) {
    const { data: mute, error: muteError } = await db
      .from("friend_mutes")
      .select("user_id")
      .eq("user_id", opts.userId)
      .eq("friend_id", opts.fromUserId)
      .maybeSingle();
    if (muteError) return 0;
    if (mute) return 0;
  }

  const { data: subs, error: subsError } = await db
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth")
    .eq("user_id", opts.userId);
  if (subsError) return 0;
  if (!subs?.length) return 0;

  // Dedupe rows are only useful for a short while; drop one batch now and then so
  // the table does not grow without limit.
  void pruneOldClaims();

  // Preserve dedupe rows written by older versions before using per-device keys.
  const { data: legacyClaim, error: legacyClaimError } = await db
    .from("push_sent")
    .select("key")
    .eq("key", opts.dedupeKey)
    .maybeSingle();
  if (legacyClaimError || legacyClaim) return 0;

  const badge = opts.category === "messages" ? await unreadCount(opts.userId).catch(() => 0) : 0;
  const ttl = PUSH_TTL_SECONDS[opts.category];
  let sent = 0;
  await Promise.all(
    subs.map(async (s) => {
      const failures = await deviceFailureCount(s.id);
      if (failures >= MAX_CONSECUTIVE_FAILURES) {
        // The device failed the same way many times; sending again only repeats the
        // failure. The app asks the user to turn notifications off and on again.
        console.warn("push paused for a device until it subscribes again", s.id, failures);
        return;
      }

      const deliveryKey = `${opts.dedupeKey}:device:${s.id}`;
      const { error: claimError } = await db
        .from("push_sent")
        .insert({ key: deliveryKey });
      if (claimError) {
        // A duplicate key means another run already handles this device. Any other
        // error means the claim was not stored, so send rather than drop the notice.
        if (claimError.code === "23505") return;
        console.error("push claim failed", claimError.message);
      }

      let delivered = false;
      try {
        const payload = {
          ...(opts.category === "messages" && settings?.hide_content
            ? { ...opts.payload, title: "新しいメッセージ", body: "メッセージが届きました" }
            : opts.payload),
          ...(badge ? { badge } : {}),
          silent: settings?.ringtone === false,
        };
        const result = await deliverToDevice({
          sub: s,
          jwk,
          payload,
          ttl,
          urgency: opts.urgency ?? "normal",
        });
        if (result.outcome === "sent") {
          sent++;
          delivered = true;
          await recordSuccess(s.id, opts.userId);
        } else if (result.outcome === "failed") {
          await recordFailure(s.id, opts.userId, result.status);
        }
      } catch (e) {
        console.error("push error", e);
      } finally {
        if (!delivered) {
          const { error } = await db.from("push_sent").delete().eq("key", deliveryKey);
          if (error) console.error("push retry claim cleanup failed", error.message);
        }
      }
    }),
  );
  return sent;
}

/** Unread direct + group messages for a user: the number shown on the home-screen app icon. */
export async function unreadCount(userId: string): Promise<number> {
  const [{ count: direct }, { data: memberships }] = await Promise.all([
    db
      .from("messages")
      .select("id", { count: "exact", head: true })
      .eq("receiver_id", userId)
      .is("read_at", null),
    db.from("group_members").select("group_id, last_read_at").eq("user_id", userId),
  ]);
  const groupCounts = await Promise.all(
    (memberships ?? []).map(async (g) => {
      let query = db
        .from("group_messages")
        .select("id", { count: "exact", head: true })
        .eq("group_id", g.group_id)
        .neq("sender_id", userId);
      // A never-read group counts every message; comparing with null would count none.
      if (g.last_read_at) query = query.gt("created_at", g.last_read_at);
      const { count } = await query.is("deleted_at", null);
      return count ?? 0;
    }),
  );
  return (direct ?? 0) + groupCounts.reduce((a, b) => a + b, 0);
}

export async function displayName(userId: string): Promise<string> {
  const { data } = await db
    .from("profiles")
    .select("display_name")
    .eq("id", userId)
    .maybeSingle();
  return data?.display_name ?? "フレンド";
}

export function previewOf(m: {
  body: string;
  file_type: string | null;
  image_path: string | null;
}): string {
  if (m.body) {
    const body = displayMentionText(m.body);
    return body.length > 80 ? `${body.slice(0, 80)}…` : body;
  }
  if (m.file_type?.startsWith("image/")) return "写真を送信しました";
  if (m.file_type?.startsWith("video/")) return "動画を送信しました";
  return "ファイルを送信しました";
}

export async function pushForMessage(messageId: string) {
  const { data: m } = await db
    .from("messages")
    .select("id, sender_id, receiver_id, body, file_type, image_path")
    .eq("id", messageId)
    .maybeSingle();
  if (!m) return 0;
  return sendPushToUser({
    userId: m.receiver_id,
    fromUserId: m.sender_id,
    category: "messages",
    payload: {
      id: m.id,
      kind: "message",
      senderId: m.sender_id,
      title: await displayName(m.sender_id),
      body: previewOf(m),
      url: `/chats?with=${m.sender_id}`,
      tag: `chat-${m.sender_id}`,
    },
    dedupeKey: `msg-${m.id}`,
  });
}

export async function pushForGroupMessage(messageId: string) {
  const { data: m } = await db
    .from("group_messages")
    .select("id, group_id, sender_id, body, file_type, image_path")
    .eq("id", messageId)
    .maybeSingle();
  if (!m) return 0;
  const [{ data: group }, { data: members }, sender] = await Promise.all([
    db.from("chat_groups").select("name").eq("id", m.group_id).maybeSingle(),
    db.from("group_members").select("user_id, muted").eq("group_id", m.group_id),
    displayName(m.sender_id),
  ]);
  const mentioned = new Set(mentionedUserIds(m.body));
  let sent = 0;
  for (const mem of members ?? []) {
    if (mem.user_id === m.sender_id || mem.muted) continue;
    const wasMentioned = mentioned.has(mem.user_id.toLowerCase());
    sent += await sendPushToUser({
      userId: mem.user_id,
      fromUserId: m.sender_id,
      category: "messages",
      payload: {
        id: m.id,
        kind: "group_message",
        senderId: m.sender_id,
        groupId: m.group_id,
        title: wasMentioned
          ? `${group?.name ?? "グループ"}でメンション`
          : (group?.name ?? "グループ"),
        body: wasMentioned
          ? `${sender}さんがあなたにメンションしました`
          : `${sender}: ${previewOf(m)}`,
        url: `/chats?group=${m.group_id}`,
        tag: `group-${m.group_id}`,
      },
      dedupeKey: `gmsg-${m.id}-${mem.user_id}`,
      ...(wasMentioned ? { urgency: "high" as const } : {}),
    });
  }
  return sent;
}
