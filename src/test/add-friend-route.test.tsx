import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Route } from "@/routes/add.$code";

const mocks = vi.hoisted(() => ({
  authChanged: undefined as
    ((event: string, session: { user: { id: string } } | null) => void) | undefined,
  getUser: vi.fn(),
  navigate: vi.fn(),
  notifyEvent: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: Record<string, unknown>) => ({
    ...options,
    options,
    useParams: () => ({ code: "０１２-３４５-６７８９" }),
  }),
  useNavigate: () => mocks.navigate,
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getUser: mocks.getUser,
      onAuthStateChange: (listener: typeof mocks.authChanged) => {
        mocks.authChanged = listener;
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      },
    },
    rpc: mocks.rpc,
  },
}));

vi.mock("@/lib/notify.functions", () => ({ notifyEvent: mocks.notifyEvent }));

const AddFriendPage = Route.options.component as React.ComponentType;

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  mocks.authChanged = undefined;
  mocks.getUser.mockResolvedValue({ data: { user: { id: "viewer" } } });
  mocks.rpc.mockResolvedValue({ data: "sent", error: null });
  mocks.notifyEvent.mockResolvedValue(undefined);
});

afterEach(() => cleanup());

describe("invite-link friend request confirmation", () => {
  it("shows the recipient and operation without sending until the explicit button is clicked", async () => {
    render(<AddFriendPage />);

    expect(await screen.findByTestId("invite-recipient-code")).toHaveTextContent("012-345-6789");
    expect(screen.getByText("このIDの相手に友だち申請を送ります。")).toBeInTheDocument();
    expect(mocks.rpc).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "友だち申請を送る" }));

    await waitFor(() =>
      expect(mocks.rpc).toHaveBeenCalledWith("send_friend_request", { code: "0123456789" }),
    );
    expect(mocks.navigate).toHaveBeenCalledWith({ to: "/friends", replace: true });
  });

  it("keeps an unauthenticated invite pending on-screen, then still requires confirmation after login", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null } });
    render(<AddFriendPage />);

    expect(await screen.findByRole("link", { name: "ログインする" })).toHaveAttribute(
      "target",
      "_blank",
    );
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(localStorage.getItem("soratalk-pending-friend-code")).toBeNull();

    act(() => {
      mocks.authChanged?.("SIGNED_IN", { user: { id: "viewer" } });
    });

    expect(await screen.findByTestId("invite-recipient-code")).toHaveTextContent("012-345-6789");
    expect(mocks.rpc).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "友だち申請を送る" }));
    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledOnce());
  });
});
