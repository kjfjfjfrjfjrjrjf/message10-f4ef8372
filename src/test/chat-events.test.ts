import { describe, expect, it } from "vitest";
import {
  decodeSharedLocation,
  encodeSharedLocation,
  isRetiredStickerMessage,
} from "@/lib/chat-events";

describe("shared location event encoding", () => {
  it("round-trips valid coordinates without exceeding the message body limit", () => {
    const body = encodeSharedLocation({
      latitude: 35.681236,
      longitude: 139.767125,
      accuracyMeters: 8.4,
    });
    expect(body).not.toBeNull();
    expect(body!.length).toBeLessThanOrEqual(1000);
    expect(decodeSharedLocation(body)).toEqual({
      latitude: 35.681236,
      longitude: 139.767125,
      accuracyMeters: 8,
    });
  });

  it("rejects coordinates outside the Earth's valid ranges", () => {
    expect(encodeSharedLocation({ latitude: 91, longitude: 0, accuracyMeters: 1 })).toBeNull();
    expect(encodeSharedLocation({ latitude: 0, longitude: -181, accuracyMeters: 1 })).toBeNull();
    expect(encodeSharedLocation({ latitude: 0, longitude: 0, accuracyMeters: -1 })).toBeNull();
  });

  it("ignores ordinary messages and malformed or oversized location payloads", () => {
    expect(decodeSharedLocation("通常のメッセージ")).toBeNull();
    expect(decodeSharedLocation("[[soratalk:location:v1]]{}")).toBeNull();
    expect(decodeSharedLocation("[[soratalk:location:v1]]not-json")).toBeNull();
    expect(decodeSharedLocation(null)).toBeNull();
  });
});

describe("retired sticker message detection", () => {
  it("recognizes only the legacy sticker-token format", () => {
    expect(isRetiredStickerMessage("[[soratalk-sticker:handdrawn-0001]]")).toBe(true);
    expect(isRetiredStickerMessage("通常のメッセージ")).toBe(false);
    expect(isRetiredStickerMessage("[[soratalk-sticker:]]")).toBe(false);
    expect(isRetiredStickerMessage(null)).toBe(false);
  });
});
