import { describe, expect, it } from "vitest";
import { escapeLikeTerm, normalizeHistoryFilters } from "@/lib/chat-history-search";

describe("chat history search filters", () => {
  it("escapes LIKE wildcards as literal characters", () => {
    expect(escapeLikeTerm("100%_\u005c_match")).toBe("100\\%\\_\\\\\\_match");
  });

  it("trims and bounds a keyword and drops invalid optional dates", () => {
    const filters = normalizeHistoryFilters({
      term: `  ${"a".repeat(120)}  `,
      fromDay: "2026-02-30",
      senderId: " ",
    });
    expect(filters.term).toBe("a".repeat(100));
    expect(filters.fromDay).toBeUndefined();
    expect(filters.senderId).toBeUndefined();
  });

  it("keeps valid date strings for inclusive day-range handling", () => {
    expect(normalizeHistoryFilters({ fromDay: "2026-12-07", toDay: "2026-12-08" })).toEqual({
      fromDay: "2026-12-07",
      toDay: "2026-12-08",
    });
  });
});
