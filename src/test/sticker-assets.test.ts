import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const assetDirectory = join(process.cwd(), "public", "stickers", "handdrawn");

describe("standalone sticker artwork assets", () => {
  it("ships 1,000 separate, byte-unique SVG illustrations", () => {
    const files = readdirSync(assetDirectory).filter((filename) => filename.endsWith(".svg"));
    const hashes = new Set<string>();

    expect(files).toHaveLength(1_000);
    for (const filename of files) {
      const svg = readFileSync(join(assetDirectory, filename), "utf8");
      expect(svg).toContain("<svg ");
      hashes.add(createHash("sha256").update(svg).digest("hex"));
    }
    expect(hashes.size).toBe(1_000);
  });

  it("includes animation and reduced-motion handling in every illustration", () => {
    const files = readdirSync(assetDirectory).filter((filename) => filename.endsWith(".svg"));
    for (const filename of files) {
      const svg = readFileSync(join(assetDirectory, filename), "utf8");
      expect(svg).toContain("@keyframes body-");
      expect(svg).toContain("@keyframes arm-");
      expect(svg).toContain("prefers-reduced-motion: reduce");
    }
  });
});
