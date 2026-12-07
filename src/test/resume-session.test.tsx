import { renderHook, waitFor, cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ navigate: vi.fn(), getSession: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => mocks.navigate }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { getSession: mocks.getSession } },
}));
import { useResumeSession } from "@/hooks/use-resume-session";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
describe("Resume saved login", () => {
  it("opens chats when a saved session exists", async () => {
    mocks.getSession.mockResolvedValue({ data: { session: { user: { id: "test-user" } } } });
    renderHook(() => useResumeSession());
    await waitFor(() =>
      expect(mocks.navigate).toHaveBeenCalledWith({ to: "/chats", search: {}, replace: true }),
    );
  });
  it("leaves the public page available after logout", async () => {
    mocks.getSession.mockResolvedValue({ data: { session: null } });
    const { result } = renderHook(() => useResumeSession());
    await waitFor(() => expect(result.current).toBe(false));
    expect(mocks.navigate).not.toHaveBeenCalled();
  });
});
