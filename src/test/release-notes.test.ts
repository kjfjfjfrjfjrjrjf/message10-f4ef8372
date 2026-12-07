import { describe, expect, it } from "vitest";
import { APP_VERSION, detectDeviceKind, releaseSeenKey, RELEASE_NOTES } from "@/lib/release-notes";

describe("Release notes and device targeting", () => {
  it("derives the app version from the newest release note", () => {
    expect(APP_VERSION).toBe("2.2.22");
    expect(RELEASE_NOTES[0]?.version).toBe(APP_VERSION);
    expect(RELEASE_NOTES.some((release) => release.version === "1.0.1")).toBe(true);
  });

  it("includes every release version shown in the update history", () => {
    expect(RELEASE_NOTES.map((release) => release.version)).toEqual([
      "2.2.22",
      "2.2.21",
      "2.2.20",
      "2.2.19",
      "2.2.18",
      "2.2.17",
      "2.2.16",
      "2.2.15",
      "2.2.14",
      "2.2.13",
      "2.2.12",
      "2.2.11",
      "2.2.10",
      "2.2.8",
      "1.0.8",
      "1.0.7",
      "1.0.6",
      "1.0.5",
      "1.0.4",
      "1.0.3",
      "1.0.2",
      "1.0.1",
      "1.0.0",
    ]);
    expect(RELEASE_NOTES.every((release) => release.items.length > 0)).toBe(true);
  });

  it("detects iPad, including desktop-mode iPadOS", () => {
    expect(detectDeviceKind("Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)", 5)).toBe("ipad");
    expect(detectDeviceKind("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15)", 5)).toBe("ipad");
    expect(detectDeviceKind("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15)", 0)).toBe("desktop");
  });

  it("keeps seen state keys separate by device and version", () => {
    expect(releaseSeenKey("ipad")).toBe("soratalk:release-seen:ipad:2.2.22");
    expect(releaseSeenKey("iphone", "1.0.1")).not.toBe(releaseSeenKey("ipad", "1.0.1"));
  });
});
