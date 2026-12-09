export type CallMediaKind = "audio" | "video";

/** Prefer HD capture for large call tiles; ideal constraints let weaker devices adapt. */
export function getCallMediaConstraints(kind: CallMediaKind): MediaStreamConstraints {
  return {
    audio: true,
    video:
      kind === "video"
        ? {
            width: { ideal: 1920 },
            height: { ideal: 1080 },
            frameRate: { ideal: 30 },
          }
        : false,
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
