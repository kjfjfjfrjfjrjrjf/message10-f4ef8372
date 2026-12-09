export const APP_UPDATE_CHECK_INTERVAL_MS = 5_000;
export const APP_UPDATE_IDLE_DELAY_MS = 10_000;
export const APP_UPDATE_RELOAD_RETRY_WINDOW_MS = 30_000;

export function getAppUpdateRetryDelay(
  previous: { version: string; at: number } | null | undefined,
  pendingVersion: string,
  now: number,
): number {
  if (previous?.version !== pendingVersion) return 0;
  return Math.max(0, APP_UPDATE_RELOAD_RETRY_WINDOW_MS - (now - previous.at));
}

function parseVersion(version: string): number[] | null {
  if (!/^\d+\.\d+\.\d+$/.test(version)) return null;
  return version.split(".").map(Number);
}

/** Only reload for a strictly newer semantic app version. */
export function isNewerAppVersion(candidate: string, current: string): boolean {
  const next = parseVersion(candidate);
  const installed = parseVersion(current);
  if (!next || !installed) return false;

  for (let index = 0; index < 3; index += 1) {
    const difference = (next[index] ?? 0) - (installed[index] ?? 0);
    if (difference !== 0) return difference > 0;
  }
  return false;
}

export function createAppVersionResponse(version: string): Response {
  return Response.json(
    { version },
    {
      headers: {
        "Cache-Control": "no-store, no-cache, max-age=0, must-revalidate",
        "CDN-Cache-Control": "no-store",
        "Cloudflare-CDN-Cache-Control": "no-store",
        Expires: "0",
        Pragma: "no-cache",
      },
    },
  );
}
