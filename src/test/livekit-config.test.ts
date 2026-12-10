import { describe, expect, it } from "vitest";
import { requireLiveKitServerConfig } from "@/lib/livekit-config.server";

describe("requireLiveKitServerConfig", () => {
  it("requires complete server-side SFU credentials", () => {
    expect(() => requireLiveKitServerConfig({})).toThrow("LiveKit SFU設定が必要です");
    expect(() =>
      requireLiveKitServerConfig({
        LIVEKIT_URL: "wss://livekit.example.test",
        LIVEKIT_API_KEY: "test-key",
      }),
    ).toThrow("LiveKit SFU設定が必要です");
  });

  it("returns the configured SFU endpoint and credentials", () => {
    expect(
      requireLiveKitServerConfig({
        LIVEKIT_URL: "wss://livekit.example.test",
        LIVEKIT_API_KEY: "test-key",
        LIVEKIT_API_SECRET: "test-secret",
      }),
    ).toEqual({
      serverUrl: "wss://livekit.example.test",
      apiKey: "test-key",
      apiSecret: "test-secret",
    });
  });
});
