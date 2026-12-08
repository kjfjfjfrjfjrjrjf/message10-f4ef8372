import { describe, expect, it } from "vitest";
import { getCallMediaConstraints } from "@/lib/call-media";

describe("getCallMediaConstraints", () => {
  it("uses conservative video capture defaults for mesh calls", () => {
    expect(getCallMediaConstraints("video")).toEqual({
      audio: true,
      video: {
        width: { ideal: 640, max: 640 },
        height: { ideal: 480, max: 480 },
        frameRate: { ideal: 15, max: 20 },
      },
    });
  });

  it("does not request a camera for audio calls", () => {
    expect(getCallMediaConstraints("audio")).toEqual({ audio: true, video: false });
  });
});
