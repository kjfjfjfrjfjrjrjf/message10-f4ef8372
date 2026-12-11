import { describe, expect, it } from "vitest";
import {
  getCallMediaConstraints,
  getCameraSwitchConstraints,
  getScreenShareConstraints,
  getCallParticipantPage,
  getNextCameraDevice,
  getCallMediaErrorMessage,
  replaceCallCameraTrack,
  CALL_VIDEO_RESOLUTION,
  CALL_VIDEO_MAX_BITRATE,
  CALL_SCREEN_SHARE_MAX_BITRATE,
  CALL_VIDEO_SIMULCAST_LAYERS,
  setCallAudioOutput,
  MAX_VISIBLE_CALL_TILES,
  requestCallMedia,
  shouldSubscribeCallTrack,
  updateCallTrackSubscription,
  mergeCallNetworkStats,
  summarizeCallNetworkStats,
  applyCallCameraExposureCorrection,
  applyCallCameraHdrCapture,
  CALL_AUDIO_PROCESSING_DEFAULTS,
  getCallAudioCaptureConstraints,
  getCallCameraExposureConstraints,
  getCallCameraHdrConstraints,
  getCallCameraPreviewFilter,
} from "@/lib/call-media";

const report = (stats: Record<string, unknown>[]): RTCStatsReport =>
  new Map(stats.map((stat, index) => [String(index), stat])) as unknown as RTCStatsReport;

describe("getCallMediaConstraints", () => {
  it("cycles to the next available camera and handles missing devices", () => {
    const cameras = [{ deviceId: "front" }, { deviceId: "rear" }];

    expect(getNextCameraDevice(cameras, "front")).toEqual({ deviceId: "rear" });
    expect(getNextCameraDevice(cameras, "rear")).toEqual({ deviceId: "front" });
    expect(getNextCameraDevice(cameras, "missing")).toEqual({ deviceId: "front" });
    expect(getNextCameraDevice(cameras.slice(0, 1), "front")).toBeNull();
  });

  it("requests 4K30 video capture with bounded latency", () => {
    expect(getCallMediaConstraints("video")).toEqual({
      audio: true,
      video: {
        width: { ideal: 3840 },
        height: { ideal: 2160 },
        frameRate: { ideal: 30 },
      },
    });
  });

  it("does not request a camera for audio calls", () => {
    expect(getCallMediaConstraints("audio")).toEqual({ audio: true, video: false });
  });

  it("requests a selected camera while retaining the 4K constraints", () => {
    expect(getCameraSwitchConstraints("rear")).toEqual({
      audio: false,
      video: {
        deviceId: { exact: "rear" },
        width: { ideal: 3840 },
        height: { ideal: 2160 },
        frameRate: { ideal: 30 },
      },
    });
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

describe("applyCallCameraExposureCorrection", () => {
  it("requests continuous exposure control without failing the call", async () => {
    const applyConstraints = vi.fn().mockResolvedValue(undefined);
    const track = { applyConstraints } as unknown as MediaStreamTrack;

    await expect(applyCallCameraExposureCorrection(track)).resolves.toBe(true);
    expect(applyConstraints).toHaveBeenCalledWith({
      advanced: [
        {
          exposureMode: "continuous",
          exposureCompensation: -1,
          whiteBalanceMode: "continuous",
          torch: false,
        },
      ],
    });
  });

  it("adds a stronger highlight reduction when HDR-style correction is enabled", async () => {
    const applyConstraints = vi.fn().mockResolvedValue(undefined);
    const track = { applyConstraints } as unknown as MediaStreamTrack;

    await expect(applyCallCameraExposureCorrection(track, -1, true)).resolves.toBe(true);
    expect(applyConstraints).toHaveBeenCalledWith({
      advanced: [
        {
          exposureMode: "continuous",
          exposureCompensation: -1.5,
          whiteBalanceMode: "continuous",
          torch: false,
        },
      ],
    });
  });

  it("ignores cameras that do not expose exposure controls", async () => {
    const track = {
      applyConstraints: vi.fn().mockRejectedValue(new Error("unsupported")),
    } as unknown as MediaStreamTrack;

    await expect(applyCallCameraExposureCorrection(track)).resolves.toBe(false);
  });

  it("sends only supported camera keys and clamps to the camera range", async () => {
    const applyConstraints = vi.fn().mockResolvedValue(undefined);
    const track = {
      applyConstraints,
      getCapabilities: () => ({
        exposureCompensation: { min: -1, max: 1, step: 0.5 },
        exposureMode: ["manual"],
        whiteBalanceMode: ["continuous"],
        torch: false,
      }),
    } as unknown as MediaStreamTrack;

    await expect(applyCallCameraExposureCorrection(track, -2, true)).resolves.toBe(true);
    expect(applyConstraints).toHaveBeenCalledWith({
      advanced: [
        {
          exposureCompensation: -1,
          exposureMode: "manual",
          whiteBalanceMode: "continuous",
        },
      ],
    });
  });

  it("skips exposure correction when a camera has no exposure capability", async () => {
    const applyConstraints = vi.fn();
    const track = {
      applyConstraints,
      getCapabilities: () => ({ exposureMode: ["continuous"] }),
    } as unknown as MediaStreamTrack;

    await expect(applyCallCameraExposureCorrection(track)).resolves.toBe(false);
    expect(applyConstraints).not.toHaveBeenCalled();
    expect(getCallCameraExposureConstraints(track)).toBeNull();
  });
});

describe("call audio processing design", () => {
  it("keeps browser-native noise suppression defaults in one overridable contract", () => {
    expect(CALL_AUDIO_PROCESSING_DEFAULTS).toEqual({
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    });
    expect(getCallAudioCaptureConstraints({ noiseSuppression: false })).toEqual({
      echoCancellation: true,
      noiseSuppression: false,
      autoGainControl: true,
    });
  });
});

describe("call camera preview correction", () => {
  it("darkens highlights for the exposure slider even without camera support", () => {
    expect(getCallCameraPreviewFilter(-2, false)).toBe("brightness(0.76) contrast(1) saturate(1)");
    expect(getCallCameraPreviewFilter(0, false)).toBe("brightness(1.00) contrast(1) saturate(1)");
  });

  it("combines highlight reduction with the HDR-style preview adjustment", () => {
    expect(getCallCameraPreviewFilter(-1, true)).toBe(
      "brightness(0.88) contrast(1.14) saturate(1.08)",
    );
  });
});

describe("hardware HDR camera capture", () => {
  it("requests high dynamic range only when the camera advertises it", async () => {
    const applyConstraints = vi.fn().mockResolvedValue(undefined);
    const track = {
      applyConstraints,
      getCapabilities: () => ({ dynamicRange: ["standard", "high"] }),
    } as unknown as MediaStreamTrack;

    expect(getCallCameraHdrConstraints(track)).toEqual({
      advanced: [{ dynamicRange: "high" }],
    });
    await expect(applyCallCameraHdrCapture(track)).resolves.toBe(true);
    expect(applyConstraints).toHaveBeenCalledWith({
      advanced: [{ dynamicRange: "high" }],
    });
  });

  it("keeps the call on exposure and preview fallback when hardware HDR is unavailable", async () => {
    const applyConstraints = vi.fn();
    const track = {
      applyConstraints,
      getCapabilities: () => ({ dynamicRange: ["standard"] }),
    } as unknown as MediaStreamTrack;

    expect(getCallCameraHdrConstraints(track)).toBeNull();
    await expect(applyCallCameraHdrCapture(track)).resolves.toBe(false);
    expect(applyConstraints).not.toHaveBeenCalled();
  });
});

describe("replaceCallCameraTrack", () => {
  it("requests the selected camera at low-latency quality and replaces the published track", async () => {
    const track = { stop: vi.fn() } as unknown as MediaStreamTrack;
    const stream = {
      getVideoTracks: () => [track],
      getTracks: () => [track],
    } as MediaStream;
    const getUserMedia = vi.fn().mockResolvedValue(stream);
    const replaceTrack = vi.fn().mockResolvedValue(undefined);

    await replaceCallCameraTrack("rear", getUserMedia, replaceTrack);

    expect(getUserMedia).toHaveBeenCalledWith(getCameraSwitchConstraints("rear"));
    expect(replaceTrack).toHaveBeenCalledWith(track);
    expect(track.stop).not.toHaveBeenCalled();
  });

  it("stops a newly captured camera if replacing the published track fails", async () => {
    const track = { stop: vi.fn() } as unknown as MediaStreamTrack;
    const stream = {
      getVideoTracks: () => [track],
      getTracks: () => [track],
    } as MediaStream;
    const failure = new Error("replace failed");

    await expect(
      replaceCallCameraTrack(
        "rear",
        vi.fn().mockResolvedValue(stream),
        vi.fn().mockRejectedValue(failure),
      ),
    ).rejects.toBe(failure);
    expect(track.stop).toHaveBeenCalledOnce();
  });

  it("stops and rejects a capture that did not provide a video track", async () => {
    const audioTrack = { stop: vi.fn() } as unknown as MediaStreamTrack;
    const stream = {
      getVideoTracks: () => [],
      getTracks: () => [audioTrack],
    } as unknown as MediaStream;

    await expect(
      replaceCallCameraTrack("rear", vi.fn().mockResolvedValue(stream), vi.fn()),
    ).rejects.toThrow("The selected camera returned no video track");
    expect(audioTrack.stop).toHaveBeenCalledOnce();
  });
});

describe("getCallMediaErrorMessage", () => {
  it("explains browser permission failures for each capture type", () => {
    const error = new DOMException("Permission denied", "NotAllowedError");

    expect(getCallMediaErrorMessage(error, "audio")).toContain("マイクの使用がブラウザーで拒否");
    expect(getCallMediaErrorMessage(error, "video")).toContain("カメラの使用がブラウザーで拒否");
    expect(getCallMediaErrorMessage(error, "screen")).toContain("画面共有が許可されていない");
  });

  it("distinguishes missing and busy devices from unsupported constraints", () => {
    expect(getCallMediaErrorMessage(new DOMException("", "NotFoundError"), "audio")).toContain(
      "マイク機器が見つかりません",
    );
    expect(getCallMediaErrorMessage(new DOMException("", "NotReadableError"), "video")).toContain(
      "別のアプリが使用中",
    );
    expect(
      getCallMediaErrorMessage(new DOMException("", "OverconstrainedError"), "video"),
    ).toContain("設定に対応していません");
  });
});

describe("getScreenShareConstraints", () => {
  it("requests 4K30 display capture where supported", () => {
    expect(getScreenShareConstraints()).toEqual({
      video: {
        width: { ideal: 3840 },
        height: { ideal: 2160 },
        frameRate: { ideal: 30 },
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

  it("targets 4K 30fps capture with a bounded real-time queue", () => {
    expect(CALL_VIDEO_RESOLUTION).toEqual({ width: 3840, height: 2160, frameRate: 30 });
  });

  it("caps camera and screen-share bandwidth to reduce congestion over long routes", () => {
    expect(CALL_VIDEO_MAX_BITRATE).toBe(8_000_000);
    expect(CALL_SCREEN_SHARE_MAX_BITRATE).toBe(4_000_000);
    expect(CALL_VIDEO_SIMULCAST_LAYERS.map(({ width, height }) => [width, height])).toEqual([
      [640, 360],
      [1280, 720],
      [1920, 1080],
      [2560, 1440],
      [3840, 2160],
    ]);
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

describe("call audio output", () => {
  it("switches unmuted media elements to the selected speaker", async () => {
    const setSinkId = vi.fn().mockResolvedValue(undefined);
    const element = {
      muted: false,
      setSinkId,
    } as unknown as HTMLMediaElement;

    await expect(setCallAudioOutput(element, "speaker-1")).resolves.toBeUndefined();
    expect(setSinkId).toHaveBeenCalledWith("speaker-1");
  });

  it("leaves muted local preview untouched and rejects unsupported output selection", async () => {
    await expect(
      setCallAudioOutput({ muted: true } as HTMLMediaElement, "speaker-1"),
    ).resolves.toBeUndefined();
    await expect(
      setCallAudioOutput({ muted: false } as HTMLMediaElement, "speaker-1"),
    ).rejects.toThrow("Audio output switching is unsupported");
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

  it("uses remote-inbound fractionLost when inbound counters are unavailable", () => {
    expect(
      summarizeCallNetworkStats([
        report([{ type: "remote-inbound-rtp", fractionLost: 0.01, roundTripTime: 0.2 }]),
      ]),
    ).toEqual({ roundTripTimeMs: 200, packetLossPercent: 1, quality: "fair" });
  });

  it("reports zero remote-inbound fractionLost instead of marking it unavailable", () => {
    expect(
      summarizeCallNetworkStats([
        report([{ type: "remote-inbound-rtp", fractionLost: 0, roundTripTime: 0.1 }]),
      ]),
    ).toEqual({ roundTripTimeMs: 100, packetLossPercent: 0, quality: "good" });
  });

  it("does not treat incomplete inbound counters as zero packet loss", () => {
    expect(
      summarizeCallNetworkStats([
        report([
          { type: "inbound-rtp", packetsReceived: 500 },
          { type: "remote-inbound-rtp", fractionLost: 0.01, roundTripTime: 0.2 },
        ]),
      ]),
    ).toEqual({ roundTripTimeMs: 200, packetLossPercent: 1, quality: "fair" });
  });

  it("preserves the latest available metric when another sample omits it", () => {
    const current = {
      roundTripTimeMs: 240,
      packetLossPercent: 2,
      quality: "fair" as const,
    };

    expect(
      mergeCallNetworkStats(current, {
        roundTripTimeMs: 180,
        packetLossPercent: null,
        quality: "fair",
      }),
    ).toEqual({ roundTripTimeMs: 180, packetLossPercent: 2, quality: "fair" });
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
