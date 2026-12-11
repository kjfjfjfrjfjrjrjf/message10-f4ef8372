import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync("drizzle/migrations/0010_security_hardening.sql", "utf8");

describe("security hardening migration", () => {
  it("does not expose arbitrary group membership or role lookups", () => {
    expect(migration).toContain("u = auth.uid()");
    expect(migration).toContain("a = auth.uid()");
    expect(migration).toContain("_user_id = auth.uid()");
    expect(migration).toContain("REVOKE SELECT ON public.user_roles FROM authenticated");
  });

  it("revokes call access after rejection and prevents request forgery", () => {
    expect(migration).toContain("status IN ('ringing','joined','left')");
    expect(migration).toContain("OLD.status IN ('rejected','left')");
    expect(migration).toContain("auth.uid() IS DISTINCT FROM OLD.receiver_id");
    expect(migration).toContain("status = 'pending'");
  });

  it("keeps group invitations creator-controlled and push endpoints allowlisted", () => {
    expect(migration).toContain("created_by = me");
    expect(migration).toContain("invitee_id = auth.uid() AND status = 'pending'");
    expect(migration).toContain("known Web Push");
    expect(migration).toContain("endpoint_host !~");
  });
});
