import { VideoPresets, type VideoCaptureOptions } from "livekit-client";
import { toast } from "sonner";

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
        resolution: VideoPresets.h1080.resolution,
      });
    }
    onSuccess();
  } catch {
    toast.error("通話デバイスを切り替えられませんでした");
  }
}
