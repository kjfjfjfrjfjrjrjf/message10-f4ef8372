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

  it("updates UI state after a camera disable resolves", async () => {
    const setCameraEnabled = vi.fn().mockResolvedValue(undefined);
    const onSuccess = vi.fn();

    await applySfuDeviceToggle(
      "video",
      false,
      { setMicrophoneEnabled: vi.fn(), setCameraEnabled },
      onSuccess,
    );

    expect(setCameraEnabled).toHaveBeenCalledWith(false);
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

    expect(setCameraEnabled).toHaveBeenCalledWith(false);
    expect(onSuccess).not.toHaveBeenCalled();
    expect(toastError).toHaveBeenCalledWith(getCallMediaErrorMessage(error, "video"));
  });

  it("falls back from 4K when the camera does not support it", async () => {
    const setCameraEnabled = vi
      .fn()
      .mockRejectedValueOnce(new Error("4K unsupported"))
      .mockResolvedValueOnce(undefined);
    const onSuccess = vi.fn();

    await applySfuDeviceToggle(
      "video",
      true,
      { setMicrophoneEnabled: vi.fn(), setCameraEnabled },
      onSuccess,
    );

    expect(setCameraEnabled).toHaveBeenCalledTimes(2);
    expect(setCameraEnabled.mock.calls[0]?.[1]).toMatchObject({
      resolution: CALL_VIDEO_RESOLUTION,
    });
    expect(setCameraEnabled.mock.calls[1]?.[1]).toMatchObject({
      resolution: { width: 2560, height: 1440, frameRate: 30 },
    });
    expect(onSuccess).toHaveBeenCalledOnce();
    expect(toastError).not.toHaveBeenCalled();
  });
});
