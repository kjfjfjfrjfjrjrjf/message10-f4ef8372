export type CallMediaKind = "audio" | "video";

export const CALL_VIDEO_RESOLUTION = {
  width: 1920,
  height: 1080,
  frameRate: 60,
} as const;

/** Target 1080p60 where supported without making lower-capability cameras reject the call. */
export function getCallMediaConstraints(kind: CallMediaKind): MediaStreamConstraints {
  return {
    audio: true,
    video:
      kind === "video"
        ? {
            width: { ideal: 1920 },
            height: { ideal: 1080 },
            frameRate: { ideal: 60 },
          }
        : false,
  };
}

/** Prefer an HD display capture instead of letting a browser silently use a low-resolution preset. */
export function getScreenShareConstraints(): MediaStreamConstraints {
  return {
    video: {
      width: { ideal: 1920 },
      height: { ideal: 1080 },
      frameRate: { ideal: 60 },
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
  let fallbackSent = 0;
  let fallbackLost = 0;
  let hasRemoteInboundCounters = false;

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
        if (typeof stat["packetsReceived"] === "number") {
          received += stat["packetsReceived"] as number;
          hasInboundCounters = true;
        }
        if (typeof stat["packetsLost"] === "number") {
          lost += Math.max(0, stat["packetsLost"] as number);
          hasInboundCounters = true;
        }
      } else if (stat.type === "remote-inbound-rtp") {
        if (typeof stat["packetsSent"] === "number") {
          fallbackSent += stat["packetsSent"] as number;
          hasRemoteInboundCounters = true;
        }
        if (typeof stat["packetsLost"] === "number") {
          fallbackLost += Math.max(0, stat["packetsLost"] as number);
          hasRemoteInboundCounters = true;
        }
        if (roundTripTimeMs === null && typeof stat["roundTripTime"] === "number") {
          roundTripTimeMs = Math.round((stat["roundTripTime"] as number) * 1000);
        }
      }
    });
  }

  const packetTotal = hasInboundCounters ? received + lost : fallbackSent + fallbackLost;
  const packetLossPercent =
    packetTotal > 0
      ? Math.round(((hasInboundCounters ? lost : fallbackLost) / packetTotal) * 1000) / 10
      : null;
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
