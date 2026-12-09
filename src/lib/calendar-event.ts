export type CalendarEventDraft = {
  title: string;
  start: string;
  end: string;
  location: string;
  description: string;
};

export type CalendarEventInitialValue = Partial<CalendarEventDraft>;

const CRLF = "\r\n";

/** Escape a value according to RFC 5545's TEXT value rules. */
export function escapeICalText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

/** Return an iCalendar DATE-TIME value in UTC (for example, 20261209T121300Z). */
export function formatICalDateTime(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) {
    throw new RangeError("予定の日時が正しくありません。");
  }

  return date
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z");
}

export function validateCalendarEventDraft(draft: CalendarEventDraft): string | null {
  if (!draft.title.trim()) return "題名を入力してください。";
  if (!draft.start) return "開始日時を入力してください。";
  if (!draft.end) return "終了日時を入力してください。";

  const start = new Date(draft.start);
  const end = new Date(draft.end);
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime())) {
    return "開始・終了日時を正しく入力してください。";
  }
  if (end.getTime() <= start.getTime()) {
    return "終了日時は開始日時より後にしてください。";
  }
  return null;
}

function foldLine(line: string): string {
  let folded = "";
  let segment = "";
  let segmentBytes = 0;

  for (const character of line) {
    const characterBytes = new TextEncoder().encode(character).length;
    if (segmentBytes + characterBytes > 75) {
      folded += `${segment}${CRLF} `;
      segment = "";
      // The leading space on a continuation line counts toward its 75 octets.
      segmentBytes = 1;
    }
    segment += character;
    segmentBytes += characterBytes;
  }

  return folded + segment;
}

function createUid(): string {
  const uuid = globalThis.crypto?.randomUUID?.();
  return `${uuid ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`}@message10`;
}

/** Build an RFC 5545 VCALENDAR containing one UTC VEVENT. */
export function buildCalendarEventIcs(
  event: CalendarEventDraft,
  timestamp: Date = new Date(),
): string {
  const validationError = validateCalendarEventDraft(event);
  if (validationError) throw new RangeError(validationError);

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Message10//Calendar Event//JA",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    `UID:${createUid()}`,
    `DTSTAMP:${formatICalDateTime(timestamp)}`,
    `DTSTART:${formatICalDateTime(event.start)}`,
    `DTEND:${formatICalDateTime(event.end)}`,
    `SUMMARY:${escapeICalText(event.title.trim())}`,
    ...(event.location ? [`LOCATION:${escapeICalText(event.location)}`] : []),
    ...(event.description ? [`DESCRIPTION:${escapeICalText(event.description)}`] : []),
    "END:VEVENT",
    "END:VCALENDAR",
  ];

  return `${lines.map(foldLine).join(CRLF)}${CRLF}`;
}

/** Create a shareable calendar file. The caller decides how and where to send it. */
export function createCalendarEventFile(
  event: CalendarEventDraft,
  timestamp: Date = new Date(),
): File {
  const filename =
    event.title
      .trim()
      // eslint-disable-next-line no-control-regex -- Remove filesystem control characters from user-provided titles.
      .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-")
      .replace(/\s+/g, "-")
      .replace(/^\.+|\.+$/g, "")
      .slice(0, 80) || "calendar-event";

  return new File([buildCalendarEventIcs(event, timestamp)], `${filename}.ics`, {
    type: "text/calendar;charset=utf-8",
  });
}
