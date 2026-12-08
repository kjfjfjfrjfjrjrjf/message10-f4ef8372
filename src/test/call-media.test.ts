import { describe, expect, it } from "vitest";
import { getCallMediaConstraints } from "@/lib/call-media";

describe("getCallMediaConstraints", () => {
  it("prefers HD video capture for large call tiles", () => {
    expect(getCallMediaConstraints("video")).toEqual({
      audio: true,
      video: {
        width: { ideal: 1920 },
        height: { ideal: 1080 },
        frameRate: { ideal: 30 },
      },
    });
  });

  it("does not request a camera for audio calls", () => {
    expect(getCallMediaConstraints("audio")).toEqual({ audio: true, video: false });
  });
});
