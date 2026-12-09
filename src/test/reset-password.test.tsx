import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ComponentType } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  updateUser: vi.fn(),
  onAuthStateChange: vi.fn(),
  authCallback: null as ((event: string, session: unknown) => void) | null,
  unsubscribe: vi.fn(),
  navigate: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => options,
  useNavigate: () => mocks.navigate,
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getSession: mocks.getSession,
      updateUser: mocks.updateUser,
      onAuthStateChange: mocks.onAuthStateChange,
    },
  },
}));

import { Route } from "@/routes/reset-password";

type RouteOptions = { component: ComponentType };
const ResetPasswordPage = (Route as unknown as RouteOptions).component;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.authCallback = null;
  mocks.getSession.mockResolvedValue({ data: { session: null } });
  mocks.onAuthStateChange.mockImplementation(
    (callback: (event: string, session: unknown) => void) => {
      mocks.authCallback = callback;
      return { data: { subscription: { unsubscribe: mocks.unsubscribe } } };
    },
  );
});

afterEach(cleanup);

describe("reset-password link recovery", () => {
  it("shows recovery instructions when getSession rejects without exposing the error", async () => {
    mocks.getSession.mockRejectedValue(new Error("private network details"));

    render(<ResetPasswordPage />);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "このリンクは無効か、有効期限が切れている可能性があります",
    );
    expect(screen.getByRole("link", { name: "ログイン画面へ戻る" })).toHaveAttribute(
      "href",
      "/auth",
    );
    expect(screen.queryByText(/private network details/i)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "もう一度確認する" })).toBeInTheDocument();
  });

  it("shows recovery instructions for an auth event without a session", async () => {
    let resolveSession!: (value: { data: { session: null } }) => void;
    mocks.getSession.mockReturnValue(
      new Promise((resolve) => {
        resolveSession = resolve;
      }),
    );
    render(<ResetPasswordPage />);

    act(() => mocks.authCallback?.("PASSWORD_RECOVERY", null));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    await act(async () => resolveSession({ data: { session: null } }));
    expect(screen.getByRole("alert")).toBeInTheDocument();
  });

  it("retries the session check and preserves the normal password-reset form when a session is found", async () => {
    mocks.getSession
      .mockRejectedValueOnce(new Error("session lookup failed"))
      .mockResolvedValueOnce({ data: { session: { user: { id: "user-1" } } } });
    render(<ResetPasswordPage />);

    fireEvent.click(await screen.findByRole("button", { name: "もう一度確認する" }));
    expect(
      await screen.findByText("新しいパスワード（8文字以上・英字と数字）"),
    ).toBeInTheDocument();
    expect(mocks.getSession).toHaveBeenCalledTimes(2);
  });

  it("opens the form for an auth event with a session", async () => {
    let resolveSession!: (value: { data: { session: null } }) => void;
    mocks.getSession.mockReturnValue(
      new Promise((resolve) => {
        resolveSession = resolve;
      }),
    );
    render(<ResetPasswordPage />);

    act(() => mocks.authCallback?.("PASSWORD_RECOVERY", { user: { id: "user-1" } }));
    expect(
      await screen.findByText("新しいパスワード（8文字以上・英字と数字）"),
    ).toBeInTheDocument();
    await act(async () => resolveSession({ data: { session: null } }));
    expect(screen.getByText("新しいパスワード（8文字以上・英字と数字）")).toBeInTheDocument();
  });

  it("unsubscribes and ignores a pending session lookup after unmount", async () => {
    let resolveSession!: (value: { data: { session: null } }) => void;
    mocks.getSession.mockReturnValue(
      new Promise((resolve) => {
        resolveSession = resolve;
      }),
    );
    const { unmount } = render(<ResetPasswordPage />);

    unmount();
    expect(mocks.unsubscribe).toHaveBeenCalledOnce();
    await act(async () => resolveSession({ data: { session: null } }));
  });
});
