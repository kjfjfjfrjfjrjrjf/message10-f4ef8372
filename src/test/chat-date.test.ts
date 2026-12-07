import { describe, expect, it } from "vitest";
import { chatDay, startsChatDay } from "@/lib/chat-date";

describe("Chat calendar dates", () => {
  it("starts with a date and only separates different calendar days", () => {
    expect(startsChatDay("2026-11-28T01:00:00Z", undefined, "Asia/Tokyo")).toBe(true);
    expect(startsChatDay("2026-11-28T05:00:00Z", "2026-11-28T01:00:00Z", "Asia/Tokyo")).toBe(false);
    expect(startsChatDay("2026-11-28T15:00:00Z", "2026-11-28T14:59:00Z", "Asia/Tokyo")).toBe(true);
  });
  it("uses local dates across month and year boundaries", () => {
    expect(chatDay("2026-12-31T15:00:00Z", "Asia/Tokyo")).toBe("2027-01-01");
    expect(chatDay("2026-12-31T15:00:00Z", "America/Los_Angeles")).toBe("2026-12-31");
  });
});
