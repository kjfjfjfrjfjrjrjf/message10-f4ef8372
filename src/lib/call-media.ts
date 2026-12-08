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
