import { buildPushHTTPRequest } from "@pushforge/builder";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { displayMentionText, mentionedUserIds } from "@/lib/group-mentions";
import { isQuietHoursNow, type QuietHours } from "@/lib/quiet-hours";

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

  const { data: settings, error: settingsError } = await supabaseAdmin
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
    const { data: mute, error: muteError } = await supabaseAdmin
      .from("friend_mutes")
      .select("user_id")
      .eq("user_id", opts.userId)
      .eq("friend_id", opts.fromUserId)
      .maybeSingle();
    if (muteError) return 0;
    if (mute) return 0;
  }

  const { data: subs, error: subsError } = await supabaseAdmin
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth")
    .eq("user_id", opts.userId);
  if (subsError) return 0;
  if (!subs?.length) return 0;

  // Preserve dedupe rows written by older versions before using per-device keys.
  const { data: legacyClaim, error: legacyClaimError } = await supabaseAdmin
    .from("push_sent")
    .select("key")
    .eq("key", opts.dedupeKey)
    .maybeSingle();
  if (legacyClaimError || legacyClaim) return 0;

  const badge = opts.category === "messages" ? await unreadCount(opts.userId).catch(() => 0) : 0;
  let sent = 0;
  await Promise.all(
    subs.map(async (s) => {
      const deliveryKey = `${opts.dedupeKey}:device:${s.id}`;
      const { error: claimError } = await supabaseAdmin
        .from("push_sent")
        .insert({ key: deliveryKey });
      if (claimError) return; // already delivered or another invocation owns this device

      let delivered = false;
      try {
        const { endpoint, headers, body } = await buildPushHTTPRequest({
          privateJWK: jwk,
          subscription: { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          message: {
            payload: {
              ...(opts.category === "messages" && settings?.hide_content
                ? { ...opts.payload, title: "新しいメッセージ", body: "メッセージが届きました" }
                : opts.payload),
              ...(badge ? { badge } : {}),
              silent: settings?.ringtone === false,
            },
            adminContact: "mailto:notify@soratalk.app",
            options: {
              ttl: opts.category === "calls" ? 60 : 86400,
              urgency: opts.urgency ?? "normal",
            },
          },
        });
        const res = await fetch(endpoint, { method: "POST", headers, body });
        if (res.status === 404 || res.status === 410) {
          // The push service says this device is gone. Drop the row so the next send
          // does not repeat the same failure; the app makes a new subscription.
          const { error: removalError } = await supabaseAdmin
            .from("push_subscriptions")
            .delete()
            .eq("id", s.id);
          if (removalError) console.error("push subscription removal failed", removalError.message);
          else console.warn("push subscription removed", res.status, s.id);
        } else if (res.ok) {
          sent++;
          delivered = true;
        } else {
          // The push service explains key mismatches and expiry here; without it a
          // silent failure looks the same as a working setup.
          const detail = typeof res.text === "function" ? await res.text().catch(() => "") : "";
          console.error("push failed", res.status, detail.slice(0, 300));
        }
      } catch (e) {
        console.error("push error", e);
      } finally {
        if (!delivered) {
          const { error } = await supabaseAdmin.from("push_sent").delete().eq("key", deliveryKey);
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
    supabaseAdmin
      .from("messages")
      .select("id", { count: "exact", head: true })
      .eq("receiver_id", userId)
      .is("read_at", null),
    supabaseAdmin.from("group_members").select("group_id, last_read_at").eq("user_id", userId),
  ]);
  const groupCounts = await Promise.all(
    (memberships ?? []).map(async (g) => {
      const { count } = await supabaseAdmin
        .from("group_messages")
        .select("id", { count: "exact", head: true })
        .eq("group_id", g.group_id)
        .neq("sender_id", userId)
        .gt("created_at", g.last_read_at)
        .is("deleted_at", null);
      return count ?? 0;
    }),
  );
  return (direct ?? 0) + groupCounts.reduce((a, b) => a + b, 0);
}

export async function displayName(userId: string): Promise<string> {
  const { data } = await supabaseAdmin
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
  const { data: m } = await supabaseAdmin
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
  const { data: m } = await supabaseAdmin
    .from("group_messages")
    .select("id, group_id, sender_id, body, file_type, image_path")
    .eq("id", messageId)
    .maybeSingle();
  if (!m) return 0;
  const [{ data: group }, { data: members }, sender] = await Promise.all([
    supabaseAdmin.from("chat_groups").select("name").eq("id", m.group_id).maybeSingle(),
    supabaseAdmin.from("group_members").select("user_id, muted").eq("group_id", m.group_id),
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
