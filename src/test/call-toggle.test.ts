import { beforeEach, describe, expect, it, vi } from "vitest";

const toastError = vi.hoisted(() => vi.fn());

vi.mock("sonner", () => ({ toast: { error: toastError } }));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => options,
  useNavigate: () => vi.fn(),
}));

import { applySfuDeviceToggle } from "@/lib/call-toggle";
import { CALL_VIDEO_RESOLUTION } from "@/lib/call-media";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("applySfuDeviceToggle", () => {
  it("updates UI state after a microphone toggle resolves", async () => {
    const setMicrophoneEnabled = vi.fn().mockResolvedValue(undefined);
    const onSuccess = vi.fn();

    await applySfuDeviceToggle(
      "audio",
      false,
      { setMicrophoneEnabled, setCameraEnabled: vi.fn() },
      onSuccess,
    );

    expect(setMicrophoneEnabled).toHaveBeenCalledWith(false);
    expect(onSuccess).toHaveBeenCalledOnce();
    expect(toastError).not.toHaveBeenCalled();
  });

  it("does not update UI state and reports failure when microphone toggling rejects", async () => {
    const setMicrophoneEnabled = vi.fn().mockRejectedValue(new Error("microphone denied"));
    const onSuccess = vi.fn();

    await applySfuDeviceToggle(
      "audio",
      false,
      { setMicrophoneEnabled, setCameraEnabled: vi.fn() },
      onSuccess,
    );

    expect(setMicrophoneEnabled).toHaveBeenCalledWith(false);
    expect(onSuccess).not.toHaveBeenCalled();
    expect(toastError).toHaveBeenCalledWith("通話デバイスを切り替えられませんでした");
  });

  it("updates UI state after a 1080p camera toggle resolves", async () => {
    const setCameraEnabled = vi.fn().mockResolvedValue(undefined);
    const onSuccess = vi.fn();

    await applySfuDeviceToggle(
      "video",
      false,
      { setMicrophoneEnabled: vi.fn(), setCameraEnabled },
      onSuccess,
    );

    expect(setCameraEnabled).toHaveBeenCalledWith(false, {
      resolution: CALL_VIDEO_RESOLUTION,
      frameRate: { ideal: 60 },
    });
    expect(onSuccess).toHaveBeenCalledOnce();
    expect(toastError).not.toHaveBeenCalled();
  });

  it("does not update UI state and reports failure when camera toggling rejects", async () => {
    const setCameraEnabled = vi.fn().mockRejectedValue(new Error("camera denied"));
    const onSuccess = vi.fn();

    await applySfuDeviceToggle(
      "video",
      false,
      { setMicrophoneEnabled: vi.fn(), setCameraEnabled },
      onSuccess,
    );

    expect(setCameraEnabled).toHaveBeenCalledWith(false, {
      resolution: CALL_VIDEO_RESOLUTION,
      frameRate: { ideal: 60 },
    });
    expect(onSuccess).not.toHaveBeenCalled();
    expect(toastError).toHaveBeenCalledWith("通話デバイスを切り替えられませんでした");
  });
});
