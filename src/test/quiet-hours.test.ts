import { describe, expect, it } from "vitest";
import { isQuietHoursNow, isValidTimeZone, type QuietHours } from "@/lib/quiet-hours";

const value: QuietHours = { enabled: true, start: "22:00", end: "07:00", days: [1] };

describe("quiet hours", () => {
  it("supports an overnight quiet interval", () => {
    expect(isQuietHoursNow(value, new Date("2026-12-07T23:00:00"))).toBe(true);
    expect(isQuietHoursNow(value, new Date("2026-12-08T01:00:00"))).toBe(true);
    expect(isQuietHoursNow(value, new Date("2026-12-07T12:00:00"))).toBe(false);
  });

  it("respects the selected weekday", () => {
    expect(isQuietHoursNow(value, new Date("2026-12-08T23:00:00"))).toBe(false);
    expect(isQuietHoursNow({ ...value, days: [2] }, new Date("2026-12-08T01:00:00"))).toBe(false);
  });

  it("wraps a Sunday overnight selection into Monday", () => {
    const sundaySelection: QuietHours = { ...value, days: [0] };
    expect(isQuietHoursNow(sundaySelection, new Date("2026-12-07T01:00:00"))).toBe(true);
  });

  it("uses the user's IANA wall clock rather than the server clock", () => {
    const tuesdayQuiet: QuietHours = { enabled: true, start: "22:00", end: "07:00", days: [2] };
    const instant = new Date("2026-12-08T14:30:00.000Z"); // Tuesday 23:30 in Tokyo; Tuesday 14:30 UTC
    expect(isQuietHoursNow(tuesdayQuiet, instant, "Asia/Tokyo")).toBe(true);
    expect(isQuietHoursNow(tuesdayQuiet, instant, "UTC")).toBe(false);
    expect(isQuietHoursNow({ ...tuesdayQuiet, days: [1] }, instant, "Asia/Tokyo")).toBe(false);
  });

  it("rejects invalid IANA timezones without suppressing all notifications", () => {
    expect(isValidTimeZone("Asia/Tokyo")).toBe(true);
    expect(isValidTimeZone("Not/A_Timezone")).toBe(false);
    expect(isQuietHoursNow(value, new Date("2026-12-08T14:30:00Z"), "Not/A_Timezone")).toBe(false);
  });
});
