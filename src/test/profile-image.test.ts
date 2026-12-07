import { describe, expect, it } from "vitest";
import { checkImage, PROFILE_IMAGE_MAX_MB } from "@/lib/data";

function fileWithSize(size: number, type = "image/png") {
  const file = new File(["avatar"], "avatar.png", { type });
  Object.defineProperty(file, "size", { configurable: true, value: size });
  return file;
}

describe("profile image validation", () => {
  it("allows images up to the 100MB profile limit", () => {
    expect(PROFILE_IMAGE_MAX_MB).toBe(100);
    expect(checkImage(fileWithSize(100 * 1024 * 1024), PROFILE_IMAGE_MAX_MB)).toBeNull();
  });

  it("rejects images larger than the profile limit", () => {
    expect(checkImage(fileWithSize(100 * 1024 * 1024 + 1), PROFILE_IMAGE_MAX_MB)).toBe(
      "画像は100MBまでです",
    );
  });
});
