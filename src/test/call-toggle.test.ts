import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const toastError = vi.hoisted(() => vi.fn());

vi.mock("sonner", () => ({ toast: { error: toastError } }));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => options,
  useNavigate: () => vi.fn(),
}));

import { applySfuDeviceToggle } from "@/lib/call-toggle";
import { CALL_VIDEO_RESOLUTION, getCallMediaErrorMessage } from "@/lib/call-media";

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  vi.restoreAllMocks();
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
    const error = new Error("microphone denied");
    const setMicrophoneEnabled = vi.fn().mockRejectedValue(error);
    const onSuccess = vi.fn();
    vi.spyOn(console, "error").mockImplementation(() => {});

    await applySfuDeviceToggle(
      "audio",
      false,
      { setMicrophoneEnabled, setCameraEnabled: vi.fn() },
      onSuccess,
    );

    expect(setMicrophoneEnabled).toHaveBeenCalledWith(false);
    expect(onSuccess).not.toHaveBeenCalled();
    expect(toastError).toHaveBeenCalledWith(getCallMediaErrorMessage(error, "audio"));
  });

  it("updates UI state after an 8K camera toggle resolves", async () => {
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
      frameRate: { ideal: 30 },
    });
    expect(onSuccess).toHaveBeenCalledOnce();
    expect(toastError).not.toHaveBeenCalled();
  });

  it("does not update UI state and reports failure when camera toggling rejects", async () => {
    const error = new Error("camera denied");
    const setCameraEnabled = vi.fn().mockRejectedValue(error);
    const onSuccess = vi.fn();
    vi.spyOn(console, "error").mockImplementation(() => {});

    await applySfuDeviceToggle(
      "video",
      false,
      { setMicrophoneEnabled: vi.fn(), setCameraEnabled },
      onSuccess,
    );

    expect(setCameraEnabled).toHaveBeenCalledWith(false, {
      resolution: CALL_VIDEO_RESOLUTION,
      frameRate: { ideal: 30 },
    });
    expect(onSuccess).not.toHaveBeenCalled();
    expect(toastError).toHaveBeenCalledWith(getCallMediaErrorMessage(error, "video"));
  });
});
