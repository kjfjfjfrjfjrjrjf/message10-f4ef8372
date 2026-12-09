const LOCATION_PREFIX = "[[soratalk:location:v1]]";
const RETIRED_STICKER_TOKEN = /^\[\[soratalk-sticker:[a-z0-9-]{1,40}\]\]$/i;
export const MAX_LOCATION_ACCURACY_METERS = 100_000;

/** Keeps old chat transcripts readable after the sticker catalog is removed. */
export function isRetiredStickerMessage(body: unknown): boolean {
  return typeof body === "string" && RETIRED_STICKER_TOKEN.test(body);
}

/** Keep a deleted-message tombstone visible only to the sender who deleted it. */
export function visibleMessagesForUser<
  T extends { sender_id: string; deleted_at?: string | null | undefined },
>(messages: readonly T[], viewerId: string): T[] {
  return messages.filter((message) => !message.deleted_at || message.sender_id === viewerId);
}

export type SharedLocation = {
  latitude: number;
  longitude: number;
  accuracyMeters: number;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isCoordinate(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
}

export function encodeSharedLocation(value: SharedLocation): string | null {
  if (
    !isCoordinate(value.latitude, -90, 90) ||
    !isCoordinate(value.longitude, -180, 180) ||
    !isCoordinate(value.accuracyMeters, 0, MAX_LOCATION_ACCURACY_METERS)
  ) {
    return null;
  }
  const body = `${LOCATION_PREFIX}${JSON.stringify({
    latitude: value.latitude,
    longitude: value.longitude,
    accuracyMeters: Math.round(value.accuracyMeters),
  })}`;
  return body.length <= 1000 ? body : null;
}

export function decodeSharedLocation(body: unknown): SharedLocation | null {
  if (typeof body !== "string" || !body.startsWith(LOCATION_PREFIX)) return null;
  try {
    const parsed: unknown = JSON.parse(body.slice(LOCATION_PREFIX.length));
    if (!isRecord(parsed)) return null;
    const { latitude, longitude, accuracyMeters } = parsed;
    if (
      !isCoordinate(latitude, -90, 90) ||
      !isCoordinate(longitude, -180, 180) ||
      !isCoordinate(accuracyMeters, 0, MAX_LOCATION_ACCURACY_METERS)
    ) {
      return null;
    }
    return { latitude, longitude, accuracyMeters };
  } catch {
    return null;
  }
}
