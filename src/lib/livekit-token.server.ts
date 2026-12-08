type LiveKitVideoGrant = {
  room: string;
  roomJoin: true;
  canPublish: true;
  canPublishSources: Array<"camera" | "microphone" | "screen_share">;
  canPublishData: false;
  canSubscribe: true;
};

type LiveKitTokenClaims = {
  iss: string;
  sub: string;
  nbf: number;
  exp: number;
  video: LiveKitVideoGrant;
};

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function encodeJson(value: unknown): string {
  return base64UrlEncode(new TextEncoder().encode(JSON.stringify(value)));
}

/** Signs a room-scoped, short-lived access token using Web Crypto (Cloudflare Worker compatible). */
export async function createLiveKitJoinToken({
  apiKey,
  apiSecret,
  room,
  identity,
  kind,
}: {
  apiKey: string;
  apiSecret: string;
  room: string;
  identity: string;
  kind: "audio" | "video";
}): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const claims: LiveKitTokenClaims = {
    iss: apiKey,
    sub: identity,
    nbf: now - 5,
    exp: now + 5 * 60,
    video: {
      room,
      roomJoin: true,
      canPublish: true,
      canPublishSources:
        kind === "audio" ? ["microphone"] : ["camera", "microphone", "screen_share"],
      canPublishData: false,
      canSubscribe: true,
    },
  };
  const unsigned = `${encodeJson({ alg: "HS256", typ: "JWT" })}.${encodeJson(claims)}`;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(apiSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(unsigned));
  return `${unsigned}.${base64UrlEncode(new Uint8Array(signature))}`;
}
