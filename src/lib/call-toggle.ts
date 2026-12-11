import type { VideoCaptureOptions } from "livekit-client";
import { toast } from "sonner";
import {
  CALL_VIDEO_FALLBACK_RESOLUTIONS,
  CALL_VIDEO_RESOLUTION,
  getCallMediaErrorMessage,
} from "@/lib/call-media";

type SfuMediaParticipant = {
  setMicrophoneEnabled: (enabled: boolean) => Promise<unknown>;
  setCameraEnabled: (
    enabled: boolean,
    options?: VideoCaptureOptions,
    publishOptions?: { degradationPreference?: "maintain-framerate" | "maintain-resolution" },
  ) => Promise<unknown>;
};

export async function setSfuCameraEnabled(
  participant: Pick<SfuMediaParticipant, "setCameraEnabled">,
  enabled: boolean,
  publishOptions?: { degradationPreference?: "maintain-framerate" | "maintain-resolution" },
) {
  if (!enabled) {
    await participant.setCameraEnabled(false);
    return;
  }
  let lastError: unknown;
  for (const resolution of CALL_VIDEO_FALLBACK_RESOLUTIONS) {
    try {
      await participant.setCameraEnabled(
        true,
        {
          resolution,
          frameRate: { ideal: CALL_VIDEO_RESOLUTION.frameRate },
        },
        publishOptions,
      );
      return;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

export async function applySfuDeviceToggle(
  type: "audio" | "video",
  enabled: boolean,
  participant: SfuMediaParticipant,
  onSuccess: () => void | Promise<void>,
) {
  try {
    if (type === "audio") {
      await participant.setMicrophoneEnabled(enabled);
    } else {
      await setSfuCameraEnabled(participant, enabled);
    }
    await onSuccess();
  } catch (error) {
    console.error(`Could not toggle call ${type}`, error);
    toast.error(getCallMediaErrorMessage(error, type));
  }
}
