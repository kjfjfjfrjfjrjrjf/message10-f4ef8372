import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  admins: [] as { user_id: string }[],
  adminLookupError: null as { message: string } | null,
  ownedGroups: [] as { id: string }[],
  groupsLookupError: null as { message: string } | null,
  members: [] as { group_id: string; user_id: string }[],
  membersLookupError: null as { message: string } | null,
  ownershipUpdateError: null as { message: string } | null,
  requestDeleteError: null as { message: string } | null,
  avatars: [] as { name: string }[],
  avatarListError: null as { message: string } | null,
  removeErrors: {} as Record<string, { message: string } | null>,
  ownershipUpdates: [] as { groupId: string; userId: string }[],
  events: [] as string[],
  rpc: vi.fn(),
  deleteUser: vi.fn(),
  remove: vi.fn(),
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => ({
      select: () => ({
        eq: async (field: string, value: string) => {
          if (table === "user_roles" && field === "role")
            return { data: mocks.admins, error: mocks.adminLookupError };
          if (table === "chat_groups" && field === "created_by")
            return { data: mocks.ownedGroups, error: mocks.groupsLookupError };
          return { data: null, error: { message: `Unexpected select: ${table}.${field}` } };
        },
        in: async (field: string, _values: string[]) => {
          if (table === "group_members" && field === "group_id")
            return { data: mocks.members, error: mocks.membersLookupError };
          return { data: null, error: { message: `Unexpected in: ${table}.${field}` } };
        },
      }),
      update: (values: { created_by: string }) => ({
        eq: async (field: string, groupId: string) => {
          if (table !== "chat_groups" || field !== "id")
            return { error: { message: `Unexpected update: ${table}.${field}` } };
          mocks.events.push(`transfer:${groupId}`);
          mocks.ownershipUpdates.push({ groupId, userId: values.created_by });
          return { error: mocks.ownershipUpdateError };
        },
      }),
      delete: () => ({
        eq: async (field: string, userId: string) => {
          if (table !== "group_join_requests" || field !== "requester_id")
            return { error: { message: `Unexpected delete: ${table}.${field}` } };
          mocks.events.push(`requests:${userId}`);
          return { error: mocks.requestDeleteError };
        },
      }),
    }),
    rpc: mocks.rpc,
    storage: {
      from: (bucket: string) => ({
        remove: (paths: string[]) => mocks.remove(bucket, paths),
        list: async (_path: string) => ({
          data: mocks.avatars,
          error: mocks.avatarListError,
        }),
      }),
    },
    auth: { admin: { deleteUser: mocks.deleteUser } },
  },
}));
import { deleteAccountAs } from "@/lib/account.server";
import { deleteAccountSchema } from "@/lib/account";

beforeEach(() => {
  mocks.admins = [];
  mocks.adminLookupError = null;
  mocks.ownedGroups = [];
  mocks.groupsLookupError = null;
  mocks.members = [];
  mocks.membersLookupError = null;
  mocks.ownershipUpdateError = null;
  mocks.requestDeleteError = null;
  mocks.avatars = [];
  mocks.avatarListError = null;
  mocks.removeErrors = {};
  mocks.ownershipUpdates = [];
  mocks.events = [];
  mocks.rpc.mockReset().mockImplementation(async () => {
    mocks.events.push("rpc");
    return { data: ["a/b/file.png"], error: null };
  });
  mocks.deleteUser.mockReset().mockResolvedValue({ error: null });
  mocks.remove.mockReset().mockImplementation(async (bucket: string, paths: string[]) => ({
    data: paths,
    error: mocks.removeErrors[bucket] ?? null,
  }));
});

describe("Deleting my account for good", () => {
  it("transfers owned groups, removes requester-owned join requests, files and the sign-in", async () => {
    mocks.ownedGroups = [{ id: "g1" }, { id: "g2" }];
    mocks.members = [
      { group_id: "g1", user_id: "u1" },
      { group_id: "g1", user_id: "u2" },
      { group_id: "g2", user_id: "u1" },
    ];
    mocks.avatars = [{ name: "avatar.png" }];

    expect(await deleteAccountAs("u1")).toEqual({ ok: true });
    expect(mocks.ownershipUpdates).toEqual([{ groupId: "g1", userId: "u2" }]);
    expect(mocks.events).toEqual(["transfer:g1", "requests:u1", "rpc"]);
    expect(mocks.rpc).toHaveBeenCalledWith("delete_account_data", { _user: "u1" });
    expect(mocks.remove).toHaveBeenNthCalledWith(1, "chat-images", ["a/b/file.png"]);
    expect(mocks.remove).toHaveBeenNthCalledWith(2, "avatars", ["u1/avatar.png"]);
    expect(mocks.deleteUser).toHaveBeenCalledWith("u1");
  });

  it("refuses the only admin, so the admin screen stays reachable", async () => {
    mocks.admins = [{ user_id: "u1" }];
    expect((await deleteAccountAs("u1")).ok).toBe(false);
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.deleteUser).not.toHaveBeenCalled();
  });

  it("fails closed when the admin-role lookup errors", async () => {
    mocks.adminLookupError = { message: "database unavailable" };
    expect(await deleteAccountAs("u1")).toEqual({ ok: false, error: "削除できませんでした" });
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.deleteUser).not.toHaveBeenCalled();
  });

  it("lets an admin delete themselves when another admin exists", async () => {
    mocks.admins = [{ user_id: "u1" }, { user_id: "u2" }];
    expect(await deleteAccountAs("u1")).toEqual({ ok: true });
  });

  it.each([
    ["group lookup", () => (mocks.groupsLookupError = { message: "unavailable" })],
    [
      "member lookup",
      () => {
        mocks.ownedGroups = [{ id: "g1" }];
        mocks.membersLookupError = { message: "unavailable" };
      },
    ],
    [
      "ownership transfer",
      () => {
        mocks.ownedGroups = [{ id: "g1" }];
        mocks.members = [{ group_id: "g1", user_id: "u2" }];
        mocks.ownershipUpdateError = { message: "unavailable" };
      },
    ],
    ["join-request cleanup", () => (mocks.requestDeleteError = { message: "unavailable" })],
  ])("aborts before account cleanup when %s fails", async (_label, setup) => {
    setup();
    expect(await deleteAccountAs("u1")).toEqual({ ok: false, error: "削除できませんでした" });
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.deleteUser).not.toHaveBeenCalled();
  });

  it("does not report success or delete the sign-in if chat-image removal fails", async () => {
    mocks.removeErrors["chat-images"] = { message: "storage unavailable" };
    expect(await deleteAccountAs("u1")).toEqual({ ok: false, error: "削除できませんでした" });
    expect(mocks.remove).toHaveBeenCalledWith("chat-images", ["a/b/file.png"]);
    expect(mocks.deleteUser).not.toHaveBeenCalled();
  });

  it("does not report success or delete the sign-in if avatar listing fails", async () => {
    mocks.avatarListError = { message: "storage unavailable" };
    expect(await deleteAccountAs("u1")).toEqual({ ok: false, error: "削除できませんでした" });
    expect(mocks.deleteUser).not.toHaveBeenCalled();
  });

  it("does not report success or delete the sign-in if avatar removal fails", async () => {
    mocks.avatars = [{ name: "avatar.png" }];
    mocks.removeErrors["avatars"] = { message: "storage unavailable" };
    expect(await deleteAccountAs("u1")).toEqual({ ok: false, error: "削除できませんでした" });
    expect(mocks.remove).toHaveBeenCalledWith("avatars", ["u1/avatar.png"]);
    expect(mocks.deleteUser).not.toHaveBeenCalled();
  });

  it("needs the confirmation word", () => {
    expect(deleteAccountSchema.safeParse({ confirm: "削除" }).success).toBe(true);
    expect(deleteAccountSchema.safeParse({ confirm: "" }).success).toBe(false);
  });
});
