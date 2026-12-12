import { decodeSharedLocation, isRetiredStickerMessage } from "@/lib/chat-events";
import { decodeAlbumMetadata, decodeNoteEvent } from "@/lib/group-board";

/** The common fields used by direct and group chat messages. */
export type ChatExportMessage = {
  sender_id: string;
  body: string;
  created_at: string;
  image_path?: string | null;
  file_name?: string | null;
  deleted_at?: string | null;
  /** Supported for callers whose source represents revocations with a separate marker. */
  revoked_at?: string | null;
  cancelled_at?: string | null;
  canceled_at?: string | null;
};

export type ChatExportParticipants = ReadonlyMap<string, string> | Readonly<Record<string, string>>;

const INTERNAL_EVENT_PREFIX = "[[soratalk:";
const DELETED_MESSAGE = "メッセージは削除されました";
const UNKNOWN_SENDER = "メンバー";
const BIDI_AND_FORMAT_CONTROLS = /[\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;
// eslint-disable-next-line no-control-regex
const CONTROL_CHARACTERS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g;
const CSV_HEADER = ["日時", "送信者", "本文", "添付ファイル"];

/** Replace unpaired UTF-16 surrogates so the resulting text is valid Unicode/UTF-8. */
function makeWellFormed(value: string): string {
  let result = "";
  for (let index = 0; index < value.length; index++) {
    const code = value.charCodeAt(index);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(index + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        result += (value[index] ?? "") + (value[index + 1] ?? "");
        index++;
      } else {
        result += "\uFFFD";
      }
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      result += "\uFFFD";
    } else {
      result += value[index];
    }
  }
  return result;
}

/** Normalize untrusted display text, preserving ordinary line breaks and tabs. */
function cleanText(value: string): string {
  return makeWellFormed(value)
    .normalize("NFC")
    .replace(/\r\n?|\u2028|\u2029/g, "\n")
    .replace(CONTROL_CHARACTERS, "")
    .replace(BIDI_AND_FORMAT_CONTROLS, "");
}

function participantName(senderId: string, participants: ChatExportParticipants): string {
  const map = participants as ReadonlyMap<string, string>;
  const name =
    typeof map.get === "function"
      ? map.get(senderId)
      : Object.prototype.hasOwnProperty.call(participants, senderId)
        ? (participants as Readonly<Record<string, string>>)[senderId]
        : undefined;
  return typeof name === "string" && name.trim()
    ? cleanText(name)
        .replace(/[\r\n\t]+/g, " ")
        .trim()
    : UNKNOWN_SENDER;
}

function timestamp(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "日時不明";
  return date
    .toISOString()
    .replace("T", " ")
    .replace(/\.000Z$/, " UTC")
    .replace(/Z$/, " UTC");
}

function isDeletedOrRevoked(message: ChatExportMessage): boolean {
  return !!(
    message.deleted_at ||
    message.revoked_at ||
    message.cancelled_at ||
    message.canceled_at
  );
}

/** Escape one field according to RFC 4180 CSV quoting rules. */
function csvField(value: string): string {
  // Message text, names, and filenames are attacker-controlled. Keep formula
  // looking cells as text when opened by Excel/Sheets.
  const safeValue = /^[=+\-@]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safeValue) ? `"${safeValue.replace(/"/g, '""')}"` : safeValue;
}

/**
 * Render a CSV transcript without database/storage identifiers or private event payloads.
 * Messages must already be in the desired chronological order; the input is not mutated.
 */
export function exportChatHistory(
  messages: readonly ChatExportMessage[],
  participants: ChatExportParticipants,
): string {
  const rows: string[][] = [CSV_HEADER];

  for (const message of messages) {
    const rawBody = typeof message.body === "string" ? message.body : "";
    const album = decodeAlbumMetadata(rawBody);
    const location = decodeSharedLocation(rawBody);

    // Board note events are hidden in chat UI. Hide all note-event payloads (including
    // malformed ones) and unknown internal protocol events rather than leaking JSON.
    if (
      decodeNoteEvent(rawBody) ||
      (rawBody.startsWith(INTERNAL_EVENT_PREFIX) && !album && !location)
    ) {
      continue;
    }

    const deleted = isDeletedOrRevoked(message);
    let body: string;
    if (deleted) {
      // Tombstones can coexist with stale rows; never reveal the old body or filename.
      body = DELETED_MESSAGE;
    } else if (album) {
      body = `アルバム：${album.albumName}${album.caption ? `\n${album.caption}` : ""}`;
    } else if (location) {
      // Coordinates are application metadata; provide a human-readable event label only.
      body = "位置情報を共有しました";
    } else if (isRetiredStickerMessage(rawBody)) {
      body = "スタンプ機能は終了しました";
    } else {
      body = cleanText(rawBody).trim();
    }

    // Keep the established attachment behavior: export only the display filename when
    // an image path exists, never a private storage path or a generated storage URL.
    const attachment =
      !deleted &&
      message.image_path &&
      typeof message.file_name === "string" &&
      message.file_name.trim()
        ? cleanAttachmentFilename(message.file_name)
        : "";
    rows.push([
      timestamp(message.created_at),
      participantName(message.sender_id, participants),
      body,
      attachment,
    ]);
  }

  return `${rows.map((row) => row.map(csvField).join(",")).join("\r\n")}\r\n`;
}

function cleanAttachmentFilename(value: string): string {
  return cleanText(value)
    .replace(/[\\/]/g, "_")
    .replace(/[\r\n\t]+/g, " ")
    .trim();
}

/** Return a filesystem-safe .csv download name with an ISO calendar date. */
export function sanitizeChatExportFilename(value: string, date: Date = new Date()): string {
  const normalized = cleanText(typeof value === "string" ? value : "")
    .replace(/[<>:"/\\|?*]/g, "_")
    .replace(/[\r\n\t]+/g, " ")
    .trim()
    .replace(/^\.+/, "")
    .replace(/[. ]+$/, "");
  let stem = normalized
    .replace(/\.(?:csv|txt)$/i, "")
    .trim()
    .replace(/[. ]+$/, "");
  stem = Array.from(stem).slice(0, 120).join("");
  if (!stem || stem === "." || stem === "..") stem = "chat-history";
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(stem)) stem = `_${stem}`;

  const validDate = Number.isFinite(date.getTime()) ? date : new Date();
  const datePart = [
    String(validDate.getFullYear()).padStart(4, "0"),
    String(validDate.getMonth() + 1).padStart(2, "0"),
    String(validDate.getDate()).padStart(2, "0"),
  ].join("-");
  return `${stem}-${datePart}.csv`;
}

/** A UTF-8 CSV Blob with BOM for spreadsheet applications. */
export function createChatExportBlob(
  messages: readonly ChatExportMessage[],
  participants: ChatExportParticipants,
): Blob {
  const utf8Bom = new Uint8Array([0xef, 0xbb, 0xbf]);
  const csvBytes = new TextEncoder().encode(exportChatHistory(messages, participants));
  return new Blob([utf8Bom, csvBytes], {
    type: "text/csv;charset=utf-8",
  });
}
