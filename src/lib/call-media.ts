import { VideoPresets } from "livekit-client";

export type CallMediaKind = "audio" | "video";
export type CallMediaErrorKind = CallMediaKind | "screen";

// Request 4K for supported cameras; simulcast and adaptive subscription prevent queue growth.
// LiveKit can select lower layers for weaker receivers and congested links.
export const CALL_VIDEO_RESOLUTION = {
  width: 3840,
  height: 2160,
  frameRate: 30,
} as const;
export const CALL_VIDEO_FALLBACK_RESOLUTIONS = [
  CALL_VIDEO_RESOLUTION,
  { width: 2560, height: 1440, frameRate: 30 },
  { width: 1920, height: 1080, frameRate: 30 },
] as const;

export const CALL_VIDEO_MAX_BITRATE = 8_000_000;
export const CALL_SCREEN_SHARE_MAX_BITRATE = 4_000_000;
export const CALL_VIDEO_SIMULCAST_LAYERS = [
  VideoPresets.h360,
  VideoPresets.h720,
  VideoPresets.h1080,
  VideoPresets.h1440,
  VideoPresets.h2160,
];
export const CALL_CAMERA_DEGRADATION_PREFERENCE = "maintain-framerate" as const;
export const CALL_SCREEN_SHARE_DEGRADATION_PREFERENCE = "maintain-resolution" as const;

export const CALL_AUDIO_PROCESSING_DEFAULTS = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
} as const;

export type CallAudioProcessingOptions = {
  echoCancellation: boolean;
  noiseSuppression: boolean;
  autoGainControl: boolean;
};

/**
 * Browser-native audio processing defaults for the next noise-control UI.
 * Keep this as a single contract so a future per-call setting can be added
 * without changing every getUserMedia/LiveKit call site.
 */
export function getCallAudioCaptureConstraints(
  overrides: Partial<CallAudioProcessingOptions> = {},
): MediaTrackConstraints {
  return { ...CALL_AUDIO_PROCESSING_DEFAULTS, ...overrides };
}

type CallCameraExposureCapabilities = {
  exposureCompensation?: { min?: number; max?: number; step?: number };
  exposureMode?: readonly string[];
  whiteBalanceMode?: readonly string[];
  torch?: boolean;
};

type CallCameraHdrCapabilities = {
  // dynamicRange is intentionally optional: it is not part of the common
  // Media Capture API yet and is exposed only by some browser/device stacks.
  dynamicRange?: readonly string[];
};

function clampCameraExposure(
  value: number,
  range?: CallCameraExposureCapabilities["exposureCompensation"],
): number {
  const safeValue = Number.isFinite(value) ? value : -1;
  const min = typeof range?.min === "number" ? range.min : -2;
  const max = typeof range?.max === "number" ? range.max : 0;
  const clamped = Math.max(min, Math.min(max, safeValue));
  const step = typeof range?.step === "number" && range.step > 0 ? range.step : 0;
  if (!step) return clamped;
  return Math.max(min, Math.min(max, Math.round((clamped - min) / step) * step + min));
}

export function getCallCameraExposureConstraints(
  track: MediaStreamTrack,
  exposureCompensation = -1,
  hdrStyle = false,
): MediaTrackConstraints | null {
  const requested = hdrStyle ? exposureCompensation - 0.5 : exposureCompensation;
  const capabilities =
    typeof track.getCapabilities === "function"
      ? (track.getCapabilities() as CallCameraExposureCapabilities)
      : null;
  const compensationRange = capabilities?.exposureCompensation;

  // If capabilities are available, never include an unsupported advanced key:
  // one rejected key would otherwise reject the entire advanced constraint set.
  if (capabilities && !compensationRange) return null;
  const advanced: Record<string, unknown> = {
    exposureCompensation: clampCameraExposure(requested, compensationRange),
  };
  if (!capabilities) {
    advanced["exposureMode"] = "continuous";
    advanced["whiteBalanceMode"] = "continuous";
    advanced["torch"] = false;
  } else {
    if (capabilities.exposureMode?.includes("manual")) advanced["exposureMode"] = "manual";
    else if (capabilities.exposureMode?.includes("continuous"))
      advanced["exposureMode"] = "continuous";
    if (capabilities.whiteBalanceMode?.includes("continuous"))
      advanced["whiteBalanceMode"] = "continuous";
    if (capabilities.torch === true) advanced["torch"] = false;
  }
  return { advanced: [advanced] } as unknown as MediaTrackConstraints;
}

/** Keep the local preview useful even when the camera lacks exposure controls. */
export function getCallCameraPreviewFilter(exposureCompensation = 0, hdrStyle = false): string {
  const exposure = Math.max(
    -2,
    Math.min(0, Number.isFinite(exposureCompensation) ? exposureCompensation : 0),
  );
  const brightness = (1 + exposure * 0.12).toFixed(2);
  return `brightness(${brightness}) contrast(${hdrStyle ? "1.14" : "1"}) saturate(${hdrStyle ? "1.08" : "1"})`;
}

/**
 * Return a hardware-HDR request only when the camera explicitly advertises it.
 * This avoids sending a non-standard constraint to browsers that cannot use it.
 */
export function getCallCameraHdrConstraints(track: MediaStreamTrack): MediaTrackConstraints | null {
  if (typeof track.getCapabilities !== "function") return null;
  const capabilities = track.getCapabilities() as CallCameraHdrCapabilities;
  const supportsHighDynamicRange = capabilities.dynamicRange?.some(
    (range) => range.toLowerCase() === "high",
  );
  return supportsHighDynamicRange
    ? ({ advanced: [{ dynamicRange: "high" }] } as unknown as MediaTrackConstraints)
    : null;
}

export async function applyCallCameraHdrCapture(track: MediaStreamTrack): Promise<boolean> {
  if (!track?.applyConstraints) return false;
  try {
    const constraints = getCallCameraHdrConstraints(track);
    if (!constraints) return false;
    await track.applyConstraints(constraints);
    return true;
  } catch {
    return false;
  }
}

/**
 * Reduce clipped highlights when the camera is pointed toward a bright window or lamp.
 * Exposure compensation is optional in browsers, so unsupported cameras safely keep auto exposure.
 */
export async function applyCallCameraExposureCorrection(
  track: MediaStreamTrack | null | undefined,
  exposureCompensation = -1,
  hdrStyle = false,
): Promise<boolean> {
  if (!track?.applyConstraints) return false;
  try {
    const constraints = getCallCameraExposureConstraints(track, exposureCompensation, hdrStyle);
    if (!constraints) return false;
    await track.applyConstraints(constraints);
    return true;
  } catch {
    // Not all cameras expose exposure controls. Do not interrupt the call for this enhancement.
    return false;
  }
}

export function getCallMediaErrorMessage(error: unknown, kind: CallMediaErrorKind): string {
  const label = kind === "audio" ? "マイク" : kind === "video" ? "カメラ" : "画面共有";
  const errorName =
    typeof error === "object" && error !== null && "name" in error && typeof error.name === "string"
      ? error.name
      : "";

  if (errorName === "NotAllowedError" || errorName === "PermissionDeniedError") {
    return kind === "screen"
      ? "画面共有が許可されていないか、選択がキャンセルされました。共有ボタンから画面を選び直し、ブラウザーのサイト設定で許可してください。"
      : `${label}の使用がブラウザーで拒否されました。アドレスバー左のサイト設定で許可し、ページを再読み込みしてください。`;
  }
  if (errorName === "NotFoundError" || errorName === "DevicesNotFoundError") {
    return `${label}機器が見つかりません。機器を接続してからもう一度お試しください。`;
  }
  if (errorName === "NotReadableError" || errorName === "TrackStartError") {
    return `${label}を開始できません。別のアプリが使用中でないか確認して、もう一度お試しください。`;
  }
  if (errorName === "OverconstrainedError" || errorName === "ConstraintNotSatisfiedError") {
    return `${label}がこの端末の映像・音声設定に対応していません。別の機器を選ぶか、設定を確認してください。`;
  }
  if (errorName === "AbortError") {
    return kind === "screen"
      ? "画面共有が中断されました。もう一度共有ボタンを押して画面を選択してください。"
      : `${label}の切替が中断されました。もう一度お試しください。`;
  }
  return `${label}を開始できませんでした。通話接続、ブラウザーの権限、機器の接続を確認してもう一度お試しください。`;
}

type MediaElementWithSinkId = HTMLMediaElement & {
  setSinkId?: (sinkId: string) => Promise<void>;
};

export async function setCallAudioOutput(element: HTMLMediaElement | null, deviceId: string) {
  if (!element || element.muted) return;
  const setSinkId = (element as MediaElementWithSinkId).setSinkId;
  if (typeof setSinkId !== "function") throw new Error("Audio output switching is unsupported");
  await setSinkId.call(element, deviceId);
}

export function getNextCameraDevice<T extends { deviceId: string }>(
  devices: readonly T[],
  activeDeviceId: string | null | undefined,
): T | null {
  if (devices.length < 2) return null;
  const activeIndex = devices.findIndex((device) => device.deviceId === activeDeviceId);
  return devices[(activeIndex + 1 + devices.length) % devices.length] ?? null;
}

export async function replaceCallCameraTrack(
  deviceId: string,
  getUserMedia: (constraints: MediaStreamConstraints) => Promise<MediaStream>,
  replaceTrack: (track: MediaStreamTrack) => Promise<unknown>,
): Promise<void> {
  const stream = await getUserMedia(getCameraSwitchConstraints(deviceId));
  const track = stream.getVideoTracks()[0];
  if (!track) {
    stream.getTracks().forEach((streamTrack) => streamTrack.stop());
    throw new Error("The selected camera returned no video track");
  }

  try {
    await replaceTrack(track);
  } catch (error) {
    stream.getTracks().forEach((streamTrack) => streamTrack.stop());
    throw error;
  }
}

/** Request 4K30 where supported; browser and device constraints remain best-effort. */
export function getCallMediaConstraints(kind: CallMediaKind): MediaStreamConstraints {
  return {
    audio: true,
    video:
      kind === "video"
        ? {
            width: { ideal: CALL_VIDEO_RESOLUTION.width },
            height: { ideal: CALL_VIDEO_RESOLUTION.height },
            frameRate: { ideal: CALL_VIDEO_RESOLUTION.frameRate },
          }
        : false,
  };
}

export function getCameraSwitchConstraints(deviceId: string): MediaStreamConstraints {
  return {
    audio: false,
    video: {
      deviceId: { exact: deviceId },
      width: { ideal: CALL_VIDEO_RESOLUTION.width },
      height: { ideal: CALL_VIDEO_RESOLUTION.height },
      frameRate: { ideal: CALL_VIDEO_RESOLUTION.frameRate },
    },
  };
}

/** Prefer 4K30 display capture where the browser and display support it. */
export function getScreenShareConstraints(): MediaStreamConstraints {
  return {
    video: {
      width: { ideal: CALL_VIDEO_RESOLUTION.width },
      height: { ideal: CALL_VIDEO_RESOLUTION.height },
      frameRate: { ideal: CALL_VIDEO_RESOLUTION.frameRate },
    },
    audio: false,
  };
}

export type CallMediaResult = {
  stream: MediaStream;
  kind: CallMediaKind;
  cameraUnavailable: boolean;
};

/** Keep an audio call alive when a video call cannot acquire a camera. */
export async function requestCallMedia(
  kind: CallMediaKind,
  getUserMedia: (constraints: MediaStreamConstraints) => Promise<MediaStream>,
): Promise<CallMediaResult> {
  try {
    return {
      stream: await getUserMedia(getCallMediaConstraints(kind)),
      kind,
      cameraUnavailable: false,
    };
  } catch (error) {
    if (kind !== "video") throw error;
    return {
      stream: await getUserMedia(getCallMediaConstraints("audio")),
      kind: "audio",
      cameraUnavailable: true,
    };
  }
}

export type CallNetworkStats = {
  roundTripTimeMs: number | null;
  packetLossPercent: number | null;
  quality: "good" | "fair" | "weak" | "unknown";
};

export const MAX_VISIBLE_CALL_TILES = 9;

export function shouldSubscribeCallTrack(kind: "audio" | "video", isVisible: boolean): boolean {
  return kind === "audio" || isVisible;
}

export function updateCallTrackSubscription(
  publication: { trackSid: string; setSubscribed: (subscribed: boolean) => void },
  subscribed: boolean,
  desiredSubscriptions: Map<string, boolean>,
): void {
  if (desiredSubscriptions.get(publication.trackSid) === subscribed) return;
  desiredSubscriptions.set(publication.trackSid, subscribed);
  publication.setSubscribed(subscribed);
}

export function getCallParticipantPage(
  participantCount: number,
  page: number,
): { pageCount: number; start: number; end: number } {
  const pageCount = Math.max(1, Math.ceil(Math.max(0, participantCount) / MAX_VISIBLE_CALL_TILES));
  const safePage = Math.min(Math.max(0, page), pageCount - 1);
  const start = safePage * MAX_VISIBLE_CALL_TILES;
  return {
    pageCount,
    start,
    end: Math.min(start + MAX_VISIBLE_CALL_TILES, participantCount),
  };
}

/** Extract only metrics exposed by browser RTCStatsReport; missing stats remain unknown. */
export function summarizeCallNetworkStats(reports: RTCStatsReport[]): CallNetworkStats {
  let roundTripTimeMs: number | null = null;
  let received = 0;
  let lost = 0;
  let hasInboundCounters = false;
  let remoteFractionLost: number | null = null;

  for (const report of reports) {
    report.forEach((raw) => {
      const stat = raw as RTCStats & Record<string, unknown>;
      if (
        stat.type === "candidate-pair" &&
        (stat["selected"] === true ||
          (stat["nominated"] === true && stat["state"] === "succeeded")) &&
        typeof stat["currentRoundTripTime"] === "number"
      ) {
        const value = Math.round((stat["currentRoundTripTime"] as number) * 1000);
        roundTripTimeMs = roundTripTimeMs === null ? value : Math.max(roundTripTimeMs, value);
      }
      if (stat.type === "inbound-rtp") {
        if (
          typeof stat["packetsReceived"] === "number" &&
          typeof stat["packetsLost"] === "number"
        ) {
          received += stat["packetsReceived"] as number;
          lost += Math.max(0, stat["packetsLost"] as number);
          hasInboundCounters = true;
        }
      } else if (stat.type === "remote-inbound-rtp") {
        if (
          typeof stat["fractionLost"] === "number" &&
          Number.isFinite(stat["fractionLost"]) &&
          stat["fractionLost"] >= 0 &&
          stat["fractionLost"] <= 1
        ) {
          remoteFractionLost =
            remoteFractionLost === null
              ? stat["fractionLost"]
              : Math.max(remoteFractionLost, stat["fractionLost"]);
        }
        if (roundTripTimeMs === null && typeof stat["roundTripTime"] === "number") {
          roundTripTimeMs = Math.round((stat["roundTripTime"] as number) * 1000);
        }
      }
    });
  }

  const packetTotal = received + lost;
  const inboundPacketLossPercent =
    hasInboundCounters && packetTotal > 0 ? Math.round((lost / packetTotal) * 1000) / 10 : null;
  const packetLossPercent =
    inboundPacketLossPercent ??
    (remoteFractionLost === null ? null : Math.round(remoteFractionLost * 1000) / 10);
  const quality =
    roundTripTimeMs === null && packetLossPercent === null
      ? "unknown"
      : (roundTripTimeMs ?? 0) > 300 || (packetLossPercent ?? 0) >= 3
        ? "weak"
        : (roundTripTimeMs ?? 0) > 150 || (packetLossPercent ?? 0) >= 1
          ? "fair"
          : "good";

  return { roundTripTimeMs, packetLossPercent, quality };
}

export function mergeCallNetworkStats(
  current: CallNetworkStats,
  sample: CallNetworkStats,
): CallNetworkStats {
  const roundTripTimeMs = sample.roundTripTimeMs ?? current.roundTripTimeMs;
  const packetLossPercent = sample.packetLossPercent ?? current.packetLossPercent;
  const quality =
    roundTripTimeMs === null && packetLossPercent === null
      ? "unknown"
      : (roundTripTimeMs ?? 0) > 300 || (packetLossPercent ?? 0) >= 3
        ? "weak"
        : (roundTripTimeMs ?? 0) > 150 || (packetLossPercent ?? 0) >= 1
          ? "fair"
          : "good";
  return { roundTripTimeMs, packetLossPercent, quality };
}
