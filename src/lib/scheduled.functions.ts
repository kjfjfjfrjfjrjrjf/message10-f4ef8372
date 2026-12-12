import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Delivers any due scheduled messages. Called by open apps instead of a per-minute schedule, so the backend can sleep when nobody uses it. */
export const deliverDueScheduled = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { pushForMessage } = await import("@/lib/push.server");
    const { data, error } = await supabaseAdmin.rpc("deliver_scheduled_messages_for", {
      _sender: context.userId,
    });
    if (error) {
      console.error(error);
      return { delivered: 0 };
    }
    const ids = (data ?? []) as string[];
    for (const id of ids) await pushForMessage(id);
    return { delivered: ids.length };
  });
