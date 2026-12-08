import { describe, expect, it } from "vitest";
import { isQuietHoursNow, type QuietHours } from "@/lib/quiet-hours";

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
});
