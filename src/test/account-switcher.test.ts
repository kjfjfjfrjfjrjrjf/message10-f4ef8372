import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ setSession: vi.fn(), forgetAccount: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { setSession: mocks.setSession } },
}));
vi.mock("@/lib/accounts", () => ({ forgetAccount: mocks.forgetAccount }));

import { switchToAccount } from "@/lib/account-switcher";
import type { SavedAccount } from "@/lib/accounts";

const savedAccount: SavedAccount = {
  id: "saved-user",
  email: "saved@example.com",
  name: "Saved",
  accessToken: "access-token",
  refreshToken: "refresh-token",
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("Switching to a saved account", () => {
  it("keeps saved credentials after a transient session error", async () => {
    mocks.setSession.mockResolvedValue({ error: { code: "unexpected_failure", status: 503 } });

    await expect(switchToAccount(savedAccount)).resolves.toBe(false);
    expect(mocks.forgetAccount).not.toHaveBeenCalled();
  });

  it("forgets credentials after the refresh token is definitively revoked", async () => {
    mocks.setSession.mockResolvedValue({
      error: { code: "refresh_token_already_used", status: 400 },
    });

    await expect(switchToAccount(savedAccount)).resolves.toBe(false);
    expect(mocks.forgetAccount).toHaveBeenCalledOnce();
    expect(mocks.forgetAccount).toHaveBeenCalledWith("saved-user");
  });
});
