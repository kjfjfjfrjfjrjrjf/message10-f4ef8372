export type LiveKitServerConfig = {
  serverUrl: string;
  apiKey: string;
  apiSecret: string;
};

export function requireLiveKitServerConfig(
  env: Readonly<Record<string, string | undefined>>,
): LiveKitServerConfig {
  const serverUrl = env["LIVEKIT_URL"];
  const apiKey = env["LIVEKIT_API_KEY"];
  const apiSecret = env["LIVEKIT_API_SECRET"];
  if (!serverUrl || !apiKey || !apiSecret) {
    throw new Error("LiveKit SFU設定が必要です。URL、API Key、API Secretを設定してください。");
  }
  return { serverUrl, apiKey, apiSecret };
}
