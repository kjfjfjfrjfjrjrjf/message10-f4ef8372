import { describe, expect, it } from "vitest";
import { summarizeByWeek, weekStart } from "@/lib/weekly-summary";

describe("weekly summary", () => {
  it("weeks start on Monday", () => {
    expect(weekStart(new Date(2026, 11, 6, 15)).getDate()).toBe(30); // Sun Dec 6 → Mon Nov 30
    expect(weekStart(new Date(2026, 11, 7, 1)).getDate()).toBe(7);
  });
  it("splits messages into weeks, newest first", () => {
    const r = summarizeByWeek([
      { body: "先週の話", sender_id: "a", created_at: new Date(2026, 11, 5).toISOString() },
      { body: "今週の話", sender_id: "a", created_at: new Date(2026, 11, 8).toISOString() },
      { body: "了解", sender_id: "b", created_at: new Date(2026, 11, 9).toISOString() },
    ]);
    expect(r.map((w) => w.count)).toEqual([2, 1]);
    expect(r[0]?.people).toBe(2);
  });
});
