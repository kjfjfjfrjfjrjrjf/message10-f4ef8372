import { buildPushHTTPRequest } from "@pushforge/builder";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { displayMentionText, mentionedUserIds } from "@/lib/group-mentions";

export type PushCategory = "messages" | "calls" | "friend_requests";
export type PushPayload = { title: string; body: string; url: string; tag: string; badge?: number };

/**
 * Sends a push notification to every device of `userId`, honouring their
 * notification settings and per-friend mutes. `dedupeKey` makes each event
 * notify at most once even if the trigger is called repeatedly.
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

  const { error: dupErr } = await supabaseAdmin.from("push_sent").insert({ key: opts.dedupeKey });
  if (dupErr) return 0; // already sent (primary key conflict)

  const { data: settings } = await supabaseAdmin
    .from("notification_settings")
    .select("*")
    .eq("user_id", opts.userId)
    .maybeSingle();
  if (settings && settings[opts.category] === false) return 0;
  if (opts.fromUserId) {
    const { data: mute } = await supabaseAdmin
      .from("friend_mutes")
      .select("user_id")
      .eq("user_id", opts.userId)
      .eq("friend_id", opts.fromUserId)
      .maybeSingle();
    if (mute) return 0;
  }

  const { data: subs } = await supabaseAdmin
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth")
    .eq("user_id", opts.userId);
  if (!subs?.length) return 0;
  const badge = opts.category === "messages" ? await unreadCount(opts.userId).catch(() => 0) : 0;
  let sent = 0;
  await Promise.all(
    subs.map(async (s) => {
      try {
        const { endpoint, headers, body } = await buildPushHTTPRequest({
          privateJWK: jwk,
          subscription: { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          message: {
            payload: {
              ...opts.payload,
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
        if (res.status === 404 || res.status === 410)
          await supabaseAdmin.from("push_subscriptions").delete().eq("id", s.id);
        else if (res.ok) sent++;
        else console.error("push failed", res.status);
      } catch (e) {
        console.error("push error", e);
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
