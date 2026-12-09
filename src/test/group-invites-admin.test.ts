import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const groupChat = readFileSync("src/components/GroupChat.tsx", "utf8");
const migration = readFileSync("drizzle/migrations/0008_group_invites_admin_only.sql", "utf8");

function rpcBody(name: string): string {
  const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = migration.match(
    new RegExp(
      `CREATE OR REPLACE FUNCTION public\\.${escapedName}\\([\\s\\S]*?\\$\\$([\\s\\S]*?)\\$\\$;`,
      "i",
    ),
  );
  if (!match) throw new Error(`RPC definition not found: ${name}`);
  return match[0];
}

describe("group invitations are creator-managed", () => {
  it("does not query pending invites for non-admin members and hides their controls", () => {
    expect(groupChat).toContain("group.created_by === me.id");
    expect(groupChat).toContain('queryKey: ["group-invites-pending", group.id, me.id]');
    expect(groupChat).toContain("enabled: open && isAdmin");
    expect(groupChat).toMatch(/\{isAdmin && !!pending\.data\?\.length && \(/);
    expect(groupChat).toMatch(/\{isAdmin && \([\s\S]*?<FriendPicker friends=\{addable\}/);
  });

  it("guards invite creation, cancellation, and legacy direct-add RPC on the server", () => {
    const invite = rpcBody("invite_group_members");
    expect(invite).toMatch(/SECURITY DEFINER SET search_path = public/i);
    expect(invite).toContain("created_by = me");
    expect(invite).toContain("public.are_friends(me, m)");
    expect(invite).toContain("member_count + pending_count + cardinality(ids) > 50");
    expect(invite).toContain("requested.user_id = me");
    expect(invite).toContain("status = 'pending'");

    const cancel = rpcBody("cancel_group_invite");
    expect(cancel).toMatch(/SECURITY DEFINER SET search_path = public/i);
    expect(cancel).toContain("cg.created_by = me");

    const directAdd = rpcBody("add_group_members");
    expect(directAdd).toMatch(/SECURITY DEFINER SET search_path = public/i);
    expect(directAdd).toContain("created_by = me");
  });

  it("limits pending-invite RPC results to the group creator and protects invite rows", () => {
    const pending = rpcBody("get_group_pending_invites");
    expect(pending).toMatch(/SECURITY DEFINER SET search_path = public/i);
    expect(pending).toContain("cg.created_by = auth.uid()");
    expect(migration).toContain("ALTER TABLE public.group_invites ENABLE ROW LEVEL SECURITY");
    expect(migration).toContain("REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER");
    expect(migration).toContain(
      "GRANT EXECUTE ON FUNCTION public.invite_group_members(uuid, uuid[]) TO authenticated",
    );
  });
});
