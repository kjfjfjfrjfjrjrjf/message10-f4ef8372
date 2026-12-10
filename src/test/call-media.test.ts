import { describe, expect, it } from "vitest";
import {
  getCallMediaConstraints,
  getScreenShareConstraints,
  getCallParticipantPage,
  CALL_VIDEO_RESOLUTION,
  MAX_VISIBLE_CALL_TILES,
  requestCallMedia,
  shouldSubscribeCallTrack,
  updateCallTrackSubscription,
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
        frameRate: { ideal: 60 },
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
        frameRate: { ideal: 60 },
      },
      audio: false,
    });
  });
});

describe("getCallParticipantPage", () => {
  it("keeps a bounded number of remote tiles per page", () => {
    expect(MAX_VISIBLE_CALL_TILES).toBe(9);
    expect(getCallParticipantPage(21, 0)).toEqual({ pageCount: 3, start: 0, end: 9 });
    expect(getCallParticipantPage(21, 1)).toEqual({ pageCount: 3, start: 9, end: 18 });
    expect(getCallParticipantPage(21, 9)).toEqual({ pageCount: 3, start: 18, end: 21 });
  });

  it("returns one safe empty page for a call without remote participants", () => {
    expect(getCallParticipantPage(0, 0)).toEqual({ pageCount: 1, start: 0, end: 0 });
  });
});

describe("call track subscriptions", () => {
  it("keeps every participant audio subscribed but only subscribes visible video", () => {
    expect(shouldSubscribeCallTrack("audio", false)).toBe(true);
    expect(shouldSubscribeCallTrack("video", true)).toBe(true);
    expect(shouldSubscribeCallTrack("video", false)).toBe(false);
  });

  it("targets 1080p 60fps capture without requiring unsupported device constraints", () => {
    expect(CALL_VIDEO_RESOLUTION).toEqual({ width: 1920, height: 1080, frameRate: 60 });
  });

  it("does not resend an unchanged subscription request", () => {
    const setSubscribed = vi.fn();
    const publication = { trackSid: "video-track", setSubscribed };
    const desiredSubscriptions = new Map<string, boolean>();

    updateCallTrackSubscription(publication, true, desiredSubscriptions);
    updateCallTrackSubscription(publication, true, desiredSubscriptions);
    updateCallTrackSubscription(publication, false, desiredSubscriptions);

    expect(setSubscribed.mock.calls).toEqual([[true], [false]]);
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
