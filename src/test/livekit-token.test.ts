import { describe, expect, it } from "vitest";
import { createLiveKitJoinToken } from "@/lib/livekit-token.server";

type TokenClaims = {
  iss: string;
  sub: string;
  nbf: number;
  exp: number;
  video: {
    room: string;
    roomJoin: boolean;
    canPublish: boolean;
    canPublishSources: string[];
    canPublishData: boolean;
    canSubscribe: boolean;
    roomAdmin?: boolean;
  };
};

function decodeBase64Url(value: string): ArrayBuffer {
  const standard = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = standard.padEnd(Math.ceil(standard.length / 4) * 4, "=");
  return Uint8Array.from(atob(padded), (character) => character.charCodeAt(0))
    .buffer as ArrayBuffer;
}

describe("createLiveKitJoinToken", () => {
  it("signs a short-lived token scoped to one room and explicit media grants", async () => {
    const apiKey = "test-api-key";
    const apiSecret = "test-api-secret";
    const token = await createLiveKitJoinToken({
      apiKey,
      apiSecret,
      room: "call-room-id",
      identity: "opaque-user-id:session-id",
      kind: "video",
    });
    const [headerPart, claimsPart, signaturePart] = token.split(".");
    expect(headerPart).toBeDefined();
    expect(claimsPart).toBeDefined();
    expect(signaturePart).toBeDefined();

    const header = JSON.parse(new TextDecoder().decode(decodeBase64Url(headerPart!))) as {
      alg: string;
      typ: string;
    };
    const claims = JSON.parse(
      new TextDecoder().decode(decodeBase64Url(claimsPart!)),
    ) as TokenClaims;
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(apiSecret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"],
    );
    const isValid = await crypto.subtle.verify(
      "HMAC",
      key,
      decodeBase64Url(signaturePart!),
      new TextEncoder().encode(`${headerPart}.${claimsPart}`),
    );

    expect(header).toEqual({ alg: "HS256", typ: "JWT" });
    expect(isValid).toBe(true);
    expect(claims.iss).toBe(apiKey);
    expect(claims.sub).toBe("opaque-user-id:session-id");
    expect(claims.nbf).toBeLessThanOrEqual(Math.floor(Date.now() / 1000));
    expect(claims.exp - claims.nbf).toBe(305);
    expect(claims.video).toEqual({
      room: "call-room-id",
      roomJoin: true,
      canPublish: true,
      canPublishSources: ["camera", "microphone", "screen_share"],
      canPublishData: false,
      canSubscribe: true,
    });
  });

  it("does not allow video sources for audio calls", async () => {
    const token = await createLiveKitJoinToken({
      apiKey: "test-api-key",
      apiSecret: "test-api-secret",
      room: "audio-call-id",
      identity: "opaque-user-id:session-id",
      kind: "audio",
    });
    const [, claimsPart] = token.split(".");
    const claims = JSON.parse(
      new TextDecoder().decode(decodeBase64Url(claimsPart!)),
    ) as TokenClaims;

    expect(claims.video.canPublishSources).toEqual(["microphone"]);
  });
});
