import { describe, expect, it } from "vitest";
import { createAppVersionResponse, isNewerAppVersion } from "@/lib/app-update";

describe("app update version checks", () => {
  it("recognizes a newer patch, minor, or major version", () => {
    expect(isNewerAppVersion("2.3.29", "2.3.28")).toBe(true);
    expect(isNewerAppVersion("2.4.0", "2.3.99")).toBe(true);
    expect(isNewerAppVersion("3.0.0", "2.99.99")).toBe(true);
  });

  it("does not reload for the same, older, or malformed version", () => {
    expect(isNewerAppVersion("2.3.28", "2.3.28")).toBe(false);
    expect(isNewerAppVersion("2.3.27", "2.3.28")).toBe(false);
    expect(isNewerAppVersion("2.3", "2.2.99")).toBe(false);
    expect(isNewerAppVersion("latest", "2.2.99")).toBe(false);
  });

  it("serves the current version with browser and CDN caching disabled", async () => {
    const response = createAppVersionResponse("2.3.29");
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("cdn-cache-control")).toBe("no-store");
    expect(response.headers.get("cloudflare-cdn-cache-control")).toBe("no-store");
    await expect(response.json()).resolves.toEqual({ version: "2.3.29" });
  });
});
