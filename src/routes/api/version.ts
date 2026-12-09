import { createFileRoute } from "@tanstack/react-router";
import { APP_VERSION } from "@/lib/app-version";
import { createAppVersionResponse } from "@/lib/app-update";

export const Route = createFileRoute("/api/version")({
  server: {
    handlers: {
      GET: () => createAppVersionResponse(APP_VERSION),
    },
  },
});
