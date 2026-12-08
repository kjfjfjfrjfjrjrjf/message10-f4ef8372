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
  it("uses the persisted session when getUser fails transiently", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null }, error: { message: "network error" } });
    mocks.getSession.mockResolvedValue({ data: { session: { user: { id: "persisted-user" } } } });

    await expect(beforeLoad()).resolves.toEqual({ userId: "persisted-user" });
    expect(mocks.getSession).toHaveBeenCalledOnce();
  });

  it("redirects when there is no verified user or persisted session", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null }, error: null });

    await expect(beforeLoad()).rejects.toMatchObject({ type: "redirect", to: "/auth" });
    expect(mocks.getSession).not.toHaveBeenCalled();
  });
});
