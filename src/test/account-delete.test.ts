import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  admins: [] as { user_id: string }[],
  rpc: vi.fn(),
  deleteUser: vi.fn(),
  remove: vi.fn(),
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: () => ({ select: () => ({ eq: async () => ({ data: mocks.admins }) }) }),
    rpc: mocks.rpc,
    storage: { from: () => ({ remove: mocks.remove, list: async () => ({ data: [] }) }) },
    auth: { admin: { deleteUser: mocks.deleteUser } },
  },
}));
import { deleteAccountAs } from "@/lib/account.server";
import { deleteAccountSchema } from "@/lib/account";

beforeEach(() => {
  mocks.admins = [];
  mocks.rpc.mockReset().mockResolvedValue({ data: ["a/b/file.png"], error: null });
  mocks.deleteUser.mockReset().mockResolvedValue({ error: null });
  mocks.remove.mockReset().mockResolvedValue({ error: null });
});

describe("Deleting my account for good", () => {
  it("removes the data, the files and the sign-in", async () => {
    expect(await deleteAccountAs("u1")).toEqual({ ok: true });
    expect(mocks.rpc).toHaveBeenCalledWith("delete_account_data", { _user: "u1" });
    expect(mocks.remove).toHaveBeenCalledWith(["a/b/file.png"]);
    expect(mocks.deleteUser).toHaveBeenCalledWith("u1");
  });
  it("refuses the only admin, so the admin screen stays reachable", async () => {
    mocks.admins = [{ user_id: "u1" }];
    expect((await deleteAccountAs("u1")).ok).toBe(false);
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.deleteUser).not.toHaveBeenCalled();
  });
  it("lets an admin delete themselves when another admin exists", async () => {
    mocks.admins = [{ user_id: "u1" }, { user_id: "u2" }];
    expect(await deleteAccountAs("u1")).toEqual({ ok: true });
  });
  it("needs the confirmation word", () => {
    expect(deleteAccountSchema.safeParse({ confirm: "削除" }).success).toBe(true);
    expect(deleteAccountSchema.safeParse({ confirm: "" }).success).toBe(false);
  });
});
