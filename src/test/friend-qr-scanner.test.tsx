import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { FriendQrScanner } from "@/components/FriendQrScanner";

const decodeFromStreamMock = vi.hoisted(() => vi.fn());

vi.mock("@zxing/browser", () => ({
  BrowserMultiFormatReader: class {
    decodeFromStream(...args: unknown[]) {
      return decodeFromStreamMock(...args);
    }
  },
}));

const getUserMedia = vi.fn();
const stopTrack = vi.fn();
const stopScanner = vi.fn();
const mediaStream = { getTracks: () => [{ stop: stopTrack }] } as unknown as MediaStream;
let mediaDevicesDescriptor: PropertyDescriptor | undefined;
let secureContextDescriptor: PropertyDescriptor | undefined;

beforeEach(() => {
  vi.clearAllMocks();
  mediaDevicesDescriptor = Object.getOwnPropertyDescriptor(navigator, "mediaDevices");
  secureContextDescriptor = Object.getOwnPropertyDescriptor(window, "isSecureContext");
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { getUserMedia },
  });
  Object.defineProperty(window, "isSecureContext", { configurable: true, value: true });
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
  getUserMedia.mockResolvedValue(mediaStream);
  decodeFromStreamMock.mockResolvedValue({ stop: stopScanner });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  if (mediaDevicesDescriptor) {
    Object.defineProperty(navigator, "mediaDevices", mediaDevicesDescriptor);
  } else {
    Reflect.deleteProperty(navigator, "mediaDevices");
  }
  if (secureContextDescriptor) {
    Object.defineProperty(window, "isSecureContext", secureContextDescriptor);
  } else {
    Reflect.deleteProperty(window, "isSecureContext");
  }
});

describe("FriendQrScanner", () => {
  it("requests the camera after an explicit user action and stops it on close", async () => {
    const { unmount } = render(<FriendQrScanner open onOpenChange={vi.fn()} onRead={vi.fn()} />);

    expect(getUserMedia).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "カメラを起動" }));

    await waitFor(() => expect(decodeFromStreamMock).toHaveBeenCalledOnce());
    expect(getUserMedia).toHaveBeenCalledWith({
      audio: false,
      video: {
        facingMode: { ideal: "environment" },
        width: { ideal: 1280 },
        height: { ideal: 720 },
        frameRate: { ideal: 30, max: 30 },
      },
    });

    unmount();
    expect(stopScanner).toHaveBeenCalledOnce();
    expect(stopTrack).toHaveBeenCalledOnce();
  });

  it("explains blocked camera permission and leaves a retry action", async () => {
    getUserMedia.mockRejectedValueOnce(new DOMException("Permission denied", "NotAllowedError"));
    render(<FriendQrScanner open onOpenChange={vi.fn()} onRead={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "カメラを起動" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("カメラがブロックされています");
    expect(screen.getByRole("button", { name: "もう一度起動" })).toBeEnabled();
  });
});
