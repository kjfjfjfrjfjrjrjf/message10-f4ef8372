import { describe, expect, it } from "vitest";
import { lastSignInAgo } from "@/lib/admin";
import { vi } from "vitest";
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));
import { latestOf } from "@/lib/admin.server";

describe("Last sign-in shown as time ago", () => {
  const now = Date.parse("2026-12-01T12:00:00Z");
  it("shows how many hours ago the account last signed in", () => {
    expect(lastSignInAgo("2026-12-01T09:00:00Z", now)).toBe("3時間前");
    expect(lastSignInAgo("2026-11-30T13:30:00Z", now)).toBe("22時間前");
  });
  it("uses minutes under an hour and days after two days", () => {
    expect(lastSignInAgo("2026-12-01T11:59:40Z", now)).toBe("たった今");
    expect(lastSignInAgo("2026-12-01T11:15:00Z", now)).toBe("45分前");
    expect(lastSignInAgo("2026-11-26T12:00:00Z", now)).toBe("5日前");
  });
  it("says so when the account has never signed in", () => {
    expect(lastSignInAgo(null, now)).toBe("まだログインしていません");
  });
});

describe("Coming online counts as signing in", () => {
  it("uses whichever is later: the last sign-in or the last time online", () => {
    expect(latestOf("2026-12-01T09:00:00Z", "2026-12-01T11:00:00+00:00")).toBe(
      "2026-12-01T11:00:00+00:00",
    );
    expect(latestOf("2026-12-01T09:00:00Z", null)).toBe("2026-12-01T09:00:00Z");
    expect(latestOf(null, null)).toBeNull();
  });
});
