import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { createLiveKitJoinToken } from "./livekit-token.server";

const liveKitConnectionSchema = z.object({ callId: z.string().uuid() });

export type LiveKitConnection =
  | { enabled: false }
  | { enabled: true; serverUrl: string; token: string; identity: string; userId: string };

/** Returns a room-limited LiveKit token only after rechecking the caller's call access on the server. */
export const getLiveKitConnection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((value) => liveKitConnectionSchema.parse(value))
  .handler(async ({ context, data }): Promise<LiveKitConnection> => {
    const serverUrl = process.env["LIVEKIT_URL"];
    const apiKey = process.env["LIVEKIT_API_KEY"];
    const apiSecret = process.env["LIVEKIT_API_SECRET"];
    if (!serverUrl && !apiKey && !apiSecret) return { enabled: false };
    if (!serverUrl || !apiKey || !apiSecret) {
      throw new Error("LiveKit設定が不足しています。URL、API Key、API Secretを設定してください。");
    }

    const { data: access, error: accessError } = await context.supabase.rpc("call_access", {
      c: data.callId,
    });
    if (accessError || access !== "ok") {
      throw new Error("この通話への参加権限を確認できませんでした。");
    }

    const { data: participants, error: participantsError } = await context.supabase.rpc(
      "call_participants",
      { c: data.callId },
    );
    if (participantsError || !participants?.includes(context.userId)) {
      throw new Error("この通話の参加者ではありません。");
    }
    const { data: call, error: callError } = await context.supabase
      .from("calls")
      .select("kind")
      .eq("id", data.callId)
      .maybeSingle();
    if (callError || !call) throw new Error("通話情報を確認できませんでした。");

    const identity = `${context.userId}:${crypto.randomUUID()}`;
    const token = await createLiveKitJoinToken({
      apiKey,
      apiSecret,
      room: data.callId,
      identity,
      kind: call.kind === "audio" ? "audio" : "video",
    });
    return { enabled: true, serverUrl, token, identity, userId: context.userId };
  });
