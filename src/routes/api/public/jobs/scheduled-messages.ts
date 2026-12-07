import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

export const Route = createFileRoute("/api/public/jobs/scheduled-messages")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { pushForMessage } = await import("@/lib/push.server");
        const { data, error } = await supabaseAdmin.rpc("deliver_scheduled_messages");
        if (error) { console.error(error); return Response.json({ success: false }, { status: 500 }); }
        const ids = (data ?? []) as string[];
        for (const id of ids) await pushForMessage(id);
        return Response.json({ success: true, delivered: ids.length });
      },
    },
  },
});
