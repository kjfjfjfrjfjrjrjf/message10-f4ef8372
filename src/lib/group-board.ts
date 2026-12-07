/**
 * Compact, versioned payloads stored in group_messages.body. Photos themselves
 * stay in group_messages.image_path; this module stores metadata only.
 */
export const MAX_DB_BODY_LENGTH = 1000;
export const MAX_NOTE_TITLE_LENGTH = 100;
export const MAX_NOTE_BODY_LENGTH = 800;
export const MAX_ALBUM_NAME_LENGTH = 100;
export const MAX_ALBUM_CAPTION_LENGTH = 800;

const NOTE_PREFIX = "[[soratalk:note:v1]]";
const ALBUM_PREFIX = "[[soratalk:album:v1]]";

export type NoteEvent =
  | { type: "upsert"; noteId: string; title: string; body: string }
  | { type: "delete"; noteId: string; tombstone: true };

export type Note = { noteId: string; title: string; body: string };

export type AlbumMetadata = {
  albumId: string;
  albumName: string;
  caption: string;
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasExactKeys(value: Record<string, unknown>, keys: string[]): boolean {
  const actual = Object.keys(value).sort();
  const expected = [...keys].sort();
  return actual.length === expected.length && actual.every((key, index) => key === expected[index]);
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

/** Counts Unicode code points, so Japanese text is limited by characters, not bytes. */
function isTextWithinLimit(
  value: unknown,
  maxLength: number,
  allowEmpty: boolean,
): value is string {
  if (typeof value !== "string" || (!allowEmpty && value.length === 0)) return false;
  return Array.from(value).length <= maxLength;
}

function isNoteEvent(value: unknown): value is NoteEvent {
  if (!isRecord(value) || !isUuid(value["noteId"])) return false;

  if (value["type"] === "upsert") {
    return (
      hasExactKeys(value, ["type", "noteId", "title", "body"]) &&
      isTextWithinLimit(value["title"], MAX_NOTE_TITLE_LENGTH, false) &&
      isTextWithinLimit(value["body"], MAX_NOTE_BODY_LENGTH, true)
    );
  }

  return (
    value["type"] === "delete" &&
    hasExactKeys(value, ["type", "noteId", "tombstone"]) &&
    value["tombstone"] === true
  );
}

function isAlbumMetadata(value: unknown): value is AlbumMetadata {
  return (
    isRecord(value) &&
    hasExactKeys(value, ["albumId", "albumName", "caption"]) &&
    isUuid(value["albumId"]) &&
    isTextWithinLimit(value["albumName"], MAX_ALBUM_NAME_LENGTH, false) &&
    isTextWithinLimit(value["caption"], MAX_ALBUM_CAPTION_LENGTH, true)
  );
}

function encode(prefix: string, value: object): string | null {
  const body = `${prefix}${JSON.stringify(value)}`;
  // string.length is deliberately conservative for surrogate pairs and DB limits.
  return body.length <= MAX_DB_BODY_LENGTH ? body : null;
}

function decodeJson(body: unknown, prefix: string): unknown | null {
  if (typeof body !== "string" || body.length > MAX_DB_BODY_LENGTH || !body.startsWith(prefix))
    return null;

  try {
    return JSON.parse(body.slice(prefix.length)) as unknown;
  } catch {
    return null;
  }
}

/** Encodes one append-only note upsert or tombstone event for group_messages.body. */
export function encodeNoteEvent(event: NoteEvent): string | null {
  if (!isNoteEvent(event)) return null;

  const payload =
    event.type === "upsert"
      ? { type: event.type, noteId: event.noteId, title: event.title, body: event.body }
      : { type: event.type, noteId: event.noteId, tombstone: true as const };
  return encode(NOTE_PREFIX, payload);
}

/** Returns null for ordinary messages, malformed payloads, or invalid note events. */
export function decodeNoteEvent(body: unknown): NoteEvent | null {
  const value = decodeJson(body, NOTE_PREFIX);
  return isNoteEvent(value) ? value : null;
}

/** Encodes album metadata; the actual photo file belongs in group_messages.image_path. */
export function encodeAlbumMetadata(metadata: AlbumMetadata): string | null {
  if (!isAlbumMetadata(metadata)) return null;
  return encode(ALBUM_PREFIX, {
    albumId: metadata.albumId,
    albumName: metadata.albumName,
    caption: metadata.caption,
  });
}

/** Returns null for ordinary messages, malformed payloads, or invalid album metadata. */
export function decodeAlbumMetadata(body: unknown): AlbumMetadata | null {
  const value = decodeJson(body, ALBUM_PREFIX);
  return isAlbumMetadata(value) ? value : null;
}

/**
 * Folds events in the chronological order supplied (normally DB created_at order).
 * Deletes remove the current note; a later upsert recreates it. Results contain
 * only live notes, in the insertion order of their most recent upsert.
 */
export function foldNoteEvents(events: readonly NoteEvent[]): Note[] {
  const current = new Map<string, Note>();

  for (const event of events) {
    if (!isNoteEvent(event)) continue;

    if (event.type === "delete") {
      current.delete(event.noteId);
    } else {
      current.set(event.noteId, { noteId: event.noteId, title: event.title, body: event.body });
    }
  }

  return Array.from(current.values());
}
