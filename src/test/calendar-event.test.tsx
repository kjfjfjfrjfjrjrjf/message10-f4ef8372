import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CalendarEventComposer } from "@/components/CalendarEventComposer";
import {
  buildCalendarEventIcs,
  createCalendarEventFile,
  escapeICalText,
  formatICalDateTime,
  validateCalendarEventDraft,
  type CalendarEventDraft,
} from "@/lib/calendar-event";

const event: CalendarEventDraft = {
  title: "定例会議",
  start: "2026-01-10T09:30:00+09:00",
  end: "2026-01-10T10:00:00+09:00",
  location: "会議室A, 東京;東棟\\受付",
  description: "一行目\r\n二行目,;\\終わり",
};

function readFileText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file);
  });
}

describe("calendar event iCalendar generation", () => {
  it("formats date-times as UTC and escapes iCalendar TEXT special characters", () => {
    expect(formatICalDateTime(event.start)).toBe("20260110T003000Z");
    expect(escapeICalText("a\\b\r\nc,d;e")).toBe("a\\\\b\\nc\\,d\\;e");
  });

  it("creates a CRLF-terminated VCALENDAR with escaped fields and UTC event times", () => {
    const ics = buildCalendarEventIcs(event, new Date("2026-01-09T12:00:00Z"));

    expect(ics).toContain("BEGIN:VCALENDAR\r\n");
    expect(ics).toContain("BEGIN:VEVENT\r\n");
    expect(ics).toContain("DTSTAMP:20260109T120000Z\r\n");
    expect(ics).toContain("DTSTART:20260110T003000Z\r\n");
    expect(ics).toContain("DTEND:20260110T010000Z\r\n");
    expect(ics).toContain("SUMMARY:定例会議\r\n");
    expect(ics).toContain("LOCATION:会議室A\\, 東京\\;東棟\\\\受付\r\n");
    expect(ics).toContain("DESCRIPTION:一行目\\n二行目\\,\\;\\\\終わり\r\n");
    expect(ics).toContain("END:VEVENT\r\nEND:VCALENDAR\r\n");
    expect(ics).not.toMatch(/(?<!\r)\n/);
  });

  it("folds long UTF-8 lines without exceeding 75 octets per physical line", () => {
    const ics = buildCalendarEventIcs(
      { ...event, title: "あ".repeat(50) },
      new Date("2026-01-09T12:00:00Z"),
    );
    const summaryLine = ics.split("\r\n").find((line) => line.startsWith("SUMMARY:"));
    expect(summaryLine).toBeDefined();
    expect(new TextEncoder().encode(summaryLine ?? "").length).toBeLessThanOrEqual(75);
    expect(ics).toContain("\r\n ");
    for (const line of ics.split("\r\n")) {
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    }
  });

  it("creates an .ics File with a safe title-based filename", async () => {
    const file = createCalendarEventFile({ ...event, title: "会議/確認" });

    expect(file).toBeInstanceOf(File);
    expect(file.name).toBe("会議-確認.ics");
    expect(file.type).toBe("text/calendar;charset=utf-8");
    expect(await readFileText(file)).toContain("BEGIN:VCALENDAR\r\n");
  });

  it("rejects missing or invalid dates and an end that is not after the start", () => {
    expect(validateCalendarEventDraft({ ...event, title: "  " })).toBe("題名を入力してください。");
    expect(validateCalendarEventDraft({ ...event, start: "" })).toBe(
      "開始日時を入力してください。",
    );
    expect(validateCalendarEventDraft({ ...event, end: "not-a-date" })).toBe(
      "開始・終了日時を正しく入力してください。",
    );
    expect(validateCalendarEventDraft({ ...event, end: event.start })).toBe(
      "終了日時は開始日時より後にしてください。",
    );
    expect(() => buildCalendarEventIcs({ ...event, end: event.start })).toThrow(RangeError);
  });
});

describe("CalendarEventComposer", () => {
  it("uses initial values and sends the generated File to onShare", async () => {
    const onShare = vi.fn();
    render(
      <CalendarEventComposer
        initialValue={{
          title: "初期予定",
          start: "2026-01-10T09:30",
          end: "2026-01-10T10:30",
          location: "東京",
          description: "持ち物あり",
        }}
        onShare={onShare}
      />,
    );

    expect(screen.getByLabelText("題名")).toHaveValue("初期予定");
    expect(screen.getByLabelText("場所（任意）")).toHaveValue("東京");
    fireEvent.click(screen.getByRole("button", { name: "予定ファイルを共有" }));

    await waitFor(() => expect(onShare).toHaveBeenCalledOnce());
    const file = vi.mocked(onShare).mock.calls[0]?.[0];
    expect(file).toBeInstanceOf(File);
    expect(file?.name).toBe("初期予定.ics");
    expect(await readFileText(file as File)).toContain("SUMMARY:初期予定\r\n");
    expect(screen.getByRole("status")).toHaveTextContent("予定ファイルを共有しました。");
  });

  it("shows a validation error and does not share when the end is not after the start", async () => {
    const onShare = vi.fn();
    render(
      <CalendarEventComposer
        initialValue={{
          title: "予定",
          start: "2026-01-10T10:00",
          end: "2026-01-10T10:00",
        }}
        onShare={onShare}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "予定ファイルを共有" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "終了日時は開始日時より後にしてください。",
    );
    expect(onShare).not.toHaveBeenCalled();
  });
});
