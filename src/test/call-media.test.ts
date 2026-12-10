import { describe, expect, it } from "vitest";
import {
  getCallMediaConstraints,
  getScreenShareConstraints,
  requestCallMedia,
  summarizeCallNetworkStats,
} from "@/lib/call-media";

const report = (stats: Record<string, unknown>[]): RTCStatsReport =>
  new Map(stats.map((stat, index) => [String(index), stat])) as unknown as RTCStatsReport;

describe("getCallMediaConstraints", () => {
  it("prefers 1080p video capture for large call tiles", () => {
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

describe("getScreenShareConstraints", () => {
  it("requests high-resolution display capture for a large screen", () => {
    expect(getScreenShareConstraints()).toEqual({
      video: {
        width: { ideal: 1920 },
        height: { ideal: 1080 },
        frameRate: { ideal: 30 },
      },
      audio: false,
    });
  });
});

describe("summarizeCallNetworkStats", () => {
  it("reports RTT and packet loss from available WebRTC stats", () => {
    expect(
      summarizeCallNetworkStats([
        report([
          {
            type: "candidate-pair",
            selected: true,
            currentRoundTripTime: 0.42,
          },
          { type: "inbound-rtp", packetsReceived: 970, packetsLost: 30 },
        ]),
      ]),
    ).toEqual({ roundTripTimeMs: 420, packetLossPercent: 3, quality: "weak" });
  });

  it("uses remote inbound counters when inbound packet counters are unavailable", () => {
    expect(
      summarizeCallNetworkStats([
        report([
          { type: "remote-inbound-rtp", packetsSent: 99, packetsLost: 1, roundTripTime: 0.2 },
        ]),
      ]),
    ).toEqual({ roundTripTimeMs: 200, packetLossPercent: 1, quality: "fair" });
  });

  it("keeps unavailable metrics unknown rather than inventing values", () => {
    expect(summarizeCallNetworkStats([report([{ type: "codec", mimeType: "video/VP8" }])])).toEqual(
      {
        roundTripTimeMs: null,
        packetLossPercent: null,
        quality: "unknown",
      },
    );
  });
});
