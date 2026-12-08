export type CallMediaKind = "audio" | "video";

/** Conservative capture defaults for the existing peer-to-peer mesh calls. */
export function getCallMediaConstraints(kind: CallMediaKind): MediaStreamConstraints {
  return {
    audio: true,
    video:
      kind === "video"
        ? {
            width: { ideal: 640, max: 640 },
            height: { ideal: 480, max: 480 },
            frameRate: { ideal: 15, max: 20 },
          }
        : false,
  };
}
