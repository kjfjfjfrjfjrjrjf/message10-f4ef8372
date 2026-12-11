import type { VideoCaptureOptions } from "livekit-client";
import { toast } from "sonner";
import { CALL_VIDEO_RESOLUTION, getCallMediaErrorMessage } from "@/lib/call-media";

export async function applySfuDeviceToggle(
  type: "audio" | "video",
  enabled: boolean,
  participant: {
    setMicrophoneEnabled: (enabled: boolean) => Promise<unknown>;
    setCameraEnabled: (enabled: boolean, options?: VideoCaptureOptions) => Promise<unknown>;
  },
  onSuccess: () => void,
) {
  try {
    if (type === "audio") {
      await participant.setMicrophoneEnabled(enabled);
    } else {
      await participant.setCameraEnabled(enabled, {
        resolution: CALL_VIDEO_RESOLUTION,
        frameRate: { ideal: CALL_VIDEO_RESOLUTION.frameRate },
      });
    }
    onSuccess();
  } catch (error) {
    console.error(`Could not toggle call ${type}`, error);
    toast.error(getCallMediaErrorMessage(error, type));
  }
}
