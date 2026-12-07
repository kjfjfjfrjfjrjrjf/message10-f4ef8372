import { beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";

const SALT = "test-salt";
const mocks = vi.hoisted(() => ({
  role: null as { id: string } | null,
  settings: { entry_code: "1111", change_salt: "test-salt", change_hash: "" },
  upsert: vi.fn(),
  del: vi.fn(),
  update: vi.fn(),
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) =>
      table === "admin_settings"
        ? {
            select: () => ({ maybeSingle: async () => ({ data: mocks.settings }) }),
            update: (v: unknown) => ({ eq: async () => mocks.update(v) }),
          }
        : {
            select: () => ({
              eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: mocks.role }) }) }),
            }),
            upsert: mocks.upsert,
            delete: () => ({ eq: () => ({ eq: mocks.del }) }),
          },
  },
}));
import {
  changeEntryCodeAs,
  matchesEntryCode,
  opensAdminScreen,
  setAdminAs,
} from "@/lib/admin.server";
import { entryCodeSchema } from "@/lib/admin";

beforeEach(() => {
  mocks.role = null;
  mocks.settings.change_hash = createHash("sha256").update(`${SALT}:right-password`).digest("hex");
  mocks.upsert.mockReset().mockResolvedValue({ error: null });
  mocks.del.mockReset().mockResolvedValue({ error: null });
  mocks.update.mockReset().mockReturnValue({ error: null });
});

describe("Giving admin-screen access", () => {
  it("refuses a caller who is not an admin", async () => {
    expect((await setAdminAs("someone", "target", true)).ok).toBe(false);
    expect(mocks.upsert).not.toHaveBeenCalled();
  });
  it("lets an admin add another admin", async () => {
    mocks.role = { id: "r1" };
    expect(await setAdminAs("admin", "target", true)).toEqual({ ok: true });
    expect(mocks.upsert).toHaveBeenCalledWith(
      { user_id: "target", role: "admin" },
      expect.anything(),
    );
  });
  it("lets an admin remove another admin but not themselves", async () => {
    mocks.role = { id: "r1" };
    expect(await setAdminAs("admin", "target", false)).toEqual({ ok: true });
    expect((await setAdminAs("admin", "admin", false)).ok).toBe(false);
    expect(mocks.del).toHaveBeenCalledTimes(1);
  });
});

describe("Changing the number that opens the admin screen", () => {
  it("only the stored number opens the screen", async () => {
    expect(await matchesEntryCode("1111")).toBe(true);
    expect(await matchesEntryCode("2222")).toBe(false);
  });
  it("the number opens the screen for an admin but not for anyone else", async () => {
    expect(await opensAdminScreen("someone", "1111")).toBe(false);
    mocks.role = { id: "r1" };
    expect(await opensAdminScreen("admin", "1111")).toBe(true);
    expect(await opensAdminScreen("admin", "2222")).toBe(false);
  });
  it("cannot be changed without the change password", async () => {
    mocks.role = { id: "r1" };
    expect((await changeEntryCodeAs("admin", "2222", "wrong-password")).ok).toBe(false);
    expect(mocks.update).not.toHaveBeenCalled();
  });
  it("cannot be changed by a non-admin even with the change password", async () => {
    expect((await changeEntryCodeAs("someone", "2222", "right-password")).ok).toBe(false);
    expect(mocks.update).not.toHaveBeenCalled();
  });
  it("is changed by an admin with the change password", async () => {
    mocks.role = { id: "r1" };
    expect(await changeEntryCodeAs("admin", "2222", "right-password")).toEqual({ ok: true });
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ entry_code: "2222" }));
  });
  it("accepts 4-12 digits but never 10", () => {
    expect(entryCodeSchema.safeParse("20140922").success).toBe(true);
    expect(entryCodeSchema.safeParse("123").success).toBe(false);
    expect(entryCodeSchema.safeParse("1234567890").success).toBe(false);
    expect(entryCodeSchema.safeParse("abcd1234").success).toBe(false);
  });
});
