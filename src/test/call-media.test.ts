import { describe, expect, it } from "vitest";
import { getCallMediaConstraints, requestCallMedia } from "@/lib/call-media";

describe("getCallMediaConstraints", () => {
  it("prefers HD video capture for large call tiles", () => {
    expect(getCallMediaConstraints("video")).toEqual({
      audio: true,
      video: {
        width: { ideal: 1920 },
        height: { ideal: 1080 },
        frameRate: { ideal: 30 },
      },
    });
  });

  it("does not request a camera for audio calls", () => {
    expect(getCallMediaConstraints("audio")).toEqual({ audio: true, video: false });
  });

  it("falls back to audio when video capture fails", async () => {
    const audioStream = {} as MediaStream;
    const getUserMedia = vi
      .fn<(constraints: MediaStreamConstraints) => Promise<MediaStream>>()
      .mockRejectedValueOnce(new Error("camera unavailable"))
      .mockResolvedValueOnce(audioStream);

    await expect(requestCallMedia("video", getUserMedia)).resolves.toEqual({
      stream: audioStream,
      kind: "audio",
      cameraUnavailable: true,
    });
    expect(getUserMedia).toHaveBeenNthCalledWith(1, getCallMediaConstraints("video"));
    expect(getUserMedia).toHaveBeenNthCalledWith(2, getCallMediaConstraints("audio"));
  });

  it("does not retry audio calls when microphone capture fails", async () => {
    const getUserMedia = vi.fn().mockRejectedValue(new Error("microphone unavailable"));

    await expect(requestCallMedia("audio", getUserMedia)).rejects.toThrow("microphone unavailable");
    expect(getUserMedia).toHaveBeenCalledTimes(1);
  });
});
