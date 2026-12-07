import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { LocationPermissionPrompt } from "@/components/LocationPermissionPrompt";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const getCurrentPosition = vi.fn();
const queryPermission = vi.fn();
let secureContextDescriptor: PropertyDescriptor | undefined;

beforeEach(() => {
  vi.clearAllMocks();
  secureContextDescriptor = Object.getOwnPropertyDescriptor(window, "isSecureContext");
  Object.defineProperty(window, "isSecureContext", { configurable: true, value: true });
  queryPermission.mockResolvedValue({ state: "prompt" });
  getCurrentPosition.mockImplementation((success: PositionCallback) =>
    success({
      coords: { latitude: 35, longitude: 139, accuracy: 12 } as GeolocationCoordinates,
      timestamp: Date.now(),
    } as GeolocationPosition),
  );
  vi.stubGlobal("navigator", {
    geolocation: { getCurrentPosition },
    permissions: { query: queryPermission },
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  if (secureContextDescriptor) {
    Object.defineProperty(window, "isSecureContext", secureContextDescriptor);
  } else {
    Object.defineProperty(window, "isSecureContext", { configurable: true, value: false });
  }
});

describe("LocationPermissionPrompt", () => {
  it("stays in the chat until allowed and requests location only after the button is pressed", async () => {
    render(<LocationPermissionPrompt />);

    expect(await screen.findByRole("status", { name: "位置情報の許可" })).toBeInTheDocument();
    expect(screen.getByText(/許可するまではこの案内が表示されます/)).toBeInTheDocument();
    expect(getCurrentPosition).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "許可する" }));

    await waitFor(() =>
      expect(screen.queryByRole("status", { name: "位置情報の許可" })).toBeNull(),
    );
    expect(getCurrentPosition).toHaveBeenCalledOnce();
    expect(toast.success).toHaveBeenCalledWith(
      "位置情報を許可しました。共有はトークで位置ボタンを押したときだけ行われます",
    );
  });

  it("hides the chat prompt when the browser already granted location access", async () => {
    queryPermission.mockResolvedValue({ state: "granted" });
    render(<LocationPermissionPrompt />);

    await waitFor(() =>
      expect(screen.queryByRole("status", { name: "位置情報の許可" })).toBeNull(),
    );
    expect(getCurrentPosition).not.toHaveBeenCalled();
  });

  it("keeps an instruction visible when location access is denied", async () => {
    queryPermission.mockResolvedValue({ state: "denied" });
    getCurrentPosition.mockImplementationOnce(
      (_success: PositionCallback, error: (error: GeolocationPositionError) => void) =>
        error({ code: 1, PERMISSION_DENIED: 1 } as GeolocationPositionError),
    );
    render(<LocationPermissionPrompt />);

    expect(await screen.findByRole("status", { name: "位置情報の許可" })).toBeInTheDocument();
    expect(
      screen.getByText(/ブラウザーのサイト設定で位置情報を許可してください/),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "許可状態を再確認" })).toBeInTheDocument();
    expect(getCurrentPosition).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "許可状態を再確認" }));
    await waitFor(() => expect(getCurrentPosition).toHaveBeenCalledOnce());
    expect(screen.getByRole("status", { name: "位置情報の許可" })).toBeInTheDocument();
  });
});
