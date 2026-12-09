import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ getUser: vi.fn(), getSession: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => options,
  redirect: (options: unknown) => ({ type: "redirect", ...(options as object) }),
  Outlet: () => null,
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { getUser: mocks.getUser, getSession: mocks.getSession } },
}));
vi.mock("@/components/AppShell", () => ({ AppShell: () => null }));

import { Route } from "@/routes/_authenticated/route";

type RouteOptions = { beforeLoad: () => Promise<{ userId: string }> };
const beforeLoad = (Route as unknown as RouteOptions).beforeLoad;

beforeEach(() => {
  vi.clearAllMocks();
});

describe("Authenticated route session recovery", () => {
  it("uses the persisted session without waiting for a network user lookup", async () => {
    mocks.getSession.mockResolvedValue({ data: { session: { user: { id: "persisted-user" } } } });

    await expect(beforeLoad()).resolves.toEqual({ userId: "persisted-user" });
    expect(mocks.getSession).toHaveBeenCalledOnce();
    expect(mocks.getUser).not.toHaveBeenCalled();
  });

  it("redirects when there is no persisted session", async () => {
    mocks.getSession.mockResolvedValue({ data: { session: null } });

    await expect(beforeLoad()).rejects.toMatchObject({ type: "redirect", to: "/auth" });
    expect(mocks.getUser).not.toHaveBeenCalled();
  });
});
