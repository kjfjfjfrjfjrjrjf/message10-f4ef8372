import { describe, expect, it } from "vitest";
import versionInfo from "../../version.json";
import {
  APP_VERSION,
  LATEST_RELEASE_VERSION,
  detectDeviceKind,
  getReleaseDetails,
  releaseSeenKey,
  RELEASE_NOTES,
} from "@/lib/release-notes";

const existingVersions = [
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
];

describe("Release notes and device targeting", () => {
  it("uses version.json as the app version independently of release notes", () => {
    expect(APP_VERSION).toBe(versionInfo.version);
    expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
    expect(LATEST_RELEASE_VERSION).toBe(RELEASE_NOTES[0]?.version);
  });

  it("retains the complete original release history", () => {
    expect(RELEASE_NOTES.map((release) => release.version)).toEqual([
      "3.4.90",
      "3.4.89",
      "3.4.88",
      "3.4.87",
      "3.4.86",
      "3.4.83",
      "3.4.82",
      "3.4.81",
      "3.4.80",
      "3.4.79",
      "3.4.78",
      "3.4.77",
      "3.4.76",
      "3.4.75",
      "3.4.74",
      "3.4.72",
      "3.4.71",
      "3.4.70",
      "3.4.61",
      "3.4.60",
      "3.4.59",
      "3.4.57",
      "3.4.48",
      "3.4.47",
      "3.4.46",
      "3.4.45",
      "3.4.44",
      "3.4.43",
      "3.4.42",
      "3.4.41",
      "3.4.40",
      "3.4.39",
      "3.4.38",
      "3.4.37",
      "3.4.36",
      "3.4.34",
      "3.4.33",
      "3.4.32",
      "3.4.31",
      "3.4.29",
      "3.4.27",
      "3.4.24",
      "3.4.22",
      "3.4.21",
      "3.4.19",
      "3.4.17",
      "3.4.16",
      "3.4.14",
      "3.4.13",
      "3.4.12",
      "3.4.11",
      "3.4.10",
      "3.4.9",
      "3.4.6",
      "3.4.5",
      "3.4.4",
      "3.4.3",
      "3.4.2",
      "3.4.1",
      "3.4.0",
      "2.4.0",
      "2.3.41",
      "2.3.39",
      "2.3.37",
      "2.3.34",
      "2.3.32",
      "2.3.31",
      "2.3.29",
      "2.3.27",
      "2.3.25",
      "2.3.24",
      "2.3.21",
      "2.3.20",
      "2.3.19",
      "2.3.18",
      "2.3.17",
      "2.3.16",
      "2.3.15",
      "2.3.14",
      "2.3.13",
      "2.3.12",
      "2.3.6",
      "2.3.5",
      "2.3.4",
      "2.3.3",
      "2.3.2",
      "2.3.1",
      "2.3.0",
      "2.2.25",
      "2.2.23",
      ...existingVersions,
    ]);
    expect(RELEASE_NOTES.every((release) => release.items.length > 0)).toBe(true);
    for (const release of RELEASE_NOTES) {
      expect(getReleaseDetails(release).length).toBeGreaterThan(0);
    }
  });

  it("categorizes latest update items by their actual effect", () => {
    const latest = RELEASE_NOTES[0];
    expect(latest?.details?.length).toBeGreaterThan(0);
    expect(new Set(latest?.details?.map((detail) => detail.category))).toEqual(
      new Set(["改善", "不具合修正"]),
    );
    expect(latest?.items[0]).toContain("動画");
    expect(latest?.details?.filter((detail) => detail.new)).toHaveLength(2);
    expect(latest?.details?.filter((detail) => detail.important)).toHaveLength(0);

    const cameraEffectsUpdate = RELEASE_NOTES.find((release) => release.version === "3.4.74");
    expect(cameraEffectsUpdate?.items[0]).toContain("逆光");
    expect(cameraEffectsUpdate?.details?.filter((detail) => detail.new)).toHaveLength(2);

    const stabilityUpdate = RELEASE_NOTES.find((release) => release.version === "3.4.70");
    expect(stabilityUpdate?.items[0]).toContain("通知とログイン状態");
    expect(stabilityUpdate?.details?.filter((detail) => detail.new)).toHaveLength(3);

    const cameraSwitchFix = RELEASE_NOTES.find((release) => release.version === "3.4.60");
    expect(cameraSwitchFix?.items[0]).toContain("画面が黒くなる");
    const videoAdaptation = RELEASE_NOTES.find((release) => release.version === "3.4.57");
    expect(videoAdaptation?.items[0]).toContain("720p");
  });

  it("detects iPad, including desktop-mode iPadOS", () => {
    expect(detectDeviceKind("Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)", 5)).toBe("ipad");
    expect(detectDeviceKind("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15)", 5)).toBe("ipad");
    expect(detectDeviceKind("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15)", 0)).toBe("desktop");
  });

  it("keeps seen keys tied to feature releases, not repeated builds", () => {
    expect(releaseSeenKey("ipad")).toBe(`soratalk:release-seen:ipad:${LATEST_RELEASE_VERSION}`);
    expect(releaseSeenKey("iphone", "1.0.1")).not.toBe(releaseSeenKey("ipad", "1.0.1"));
    expect(releaseSeenKey("ipad", "2.2.24")).not.toBe(releaseSeenKey("ipad", "2.2.23"));
  });
});
