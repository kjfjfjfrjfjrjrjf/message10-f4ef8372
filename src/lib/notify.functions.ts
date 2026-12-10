import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const Input = z.object({
  kind: z.enum(["message", "group_message", "call", "friend_request"]),
  id: z.string().uuid().optional(),
});

export const getPushServerConfiguration = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => ({ configured: Boolean(process.env["VAPID_PRIVATE_JWK"]) }));

/** Sends one test push to the caller's own devices so they can see that push works. */
export const sendTestNotification = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const push = await import("@/lib/push.server");
    return push.sendTestPushToUser(context.userId);
  });

/** Tells the app whether this device is paused after repeated push failures. */
export const getPushDeliveryHealth = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ endpoint: z.string().max(2000) }).parse(d))
  .handler(async ({ data, context }) => {
    const push = await import("@/lib/push.server");
    return push.deviceDeliveryHealth(context.userId, data.endpoint);
  });

/** Called by the sender's app right after an event so the other side gets a push notification. */
export const notifyEvent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => Input.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const push = await import("@/lib/push.server");

    if (data.kind === "message" && data.id) {
      // RLS: the caller can only read messages they sent or received; require sender.
      const { data: m } = await supabase
        .from("messages")
        .select("id, sender_id, created_at")
        .eq("id", data.id)
        .maybeSingle();
      if (!m || m.sender_id !== userId) return { sent: 0 };
      if (Date.now() - new Date(m.created_at).getTime() > 5 * 60 * 1000) return { sent: 0 };
      return { sent: await push.pushForMessage(m.id) };
    }

    if (data.kind === "group_message" && data.id) {
      // RLS: only group members can read it; require the caller to be the sender.
      const { data: m } = await supabase
        .from("group_messages")
        .select("id, sender_id, created_at")
        .eq("id", data.id)
        .maybeSingle();
      if (!m || m.sender_id !== userId) return { sent: 0 };
      if (Date.now() - new Date(m.created_at).getTime() > 5 * 60 * 1000) return { sent: 0 };
      return { sent: await push.pushForGroupMessage(m.id) };
    }

    if (data.kind === "call" && data.id) {
      const { data: call } = await supabase
        .from("calls")
        .select("id, host_id, kind, created_at")
        .eq("id", data.id)
        .maybeSingle();
      if (!call || call.host_id !== userId) return { sent: 0 };
      const { data: invites } = await supabase
        .from("call_invites")
        .select("user_id")
        .eq("call_id", call.id);
      const name = await push.displayName(userId);
      const label =
        call.kind === "audio"
          ? "音声通話"
          : (invites?.length ?? 0) > 1
            ? "ビデオ会議"
            : "ビデオ通話";
      let sent = 0;
      for (const inv of invites ?? []) {
        sent += await push.sendPushToUser({
          userId: inv.user_id,
          fromUserId: userId,
          category: "calls",
          urgency: "high",
          payload: {
            title: `${name}さんから${label}`,
            body: "タップして参加",
            url: `/call/${call.id}`,
            tag: `call-${call.id}`,
          },
          dedupeKey: `call-${call.id}-${inv.user_id}`,
        });
      }
      return { sent };
    }

    if (data.kind === "friend_request") {
      const { data: r } = await supabase
        .from("friend_requests")
        .select("id, receiver_id, created_at")
        .eq("sender_id", userId)
        .eq("status", "pending")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (!r || Date.now() - new Date(r.created_at).getTime() > 5 * 60 * 1000) return { sent: 0 };
      const name = await push.displayName(userId);
      return {
        sent: await push.sendPushToUser({
          userId: r.receiver_id,
          fromUserId: null,
          category: "friend_requests",
          payload: {
            title: "新しいフレンド申請",
            body: `${name}さんから申請が届きました`,
            url: "/friends",
            tag: "friend-request",
          },
          dedupeKey: `fr-${r.id}`,
        }),
      };
    }
    return { sent: 0 };
  });
