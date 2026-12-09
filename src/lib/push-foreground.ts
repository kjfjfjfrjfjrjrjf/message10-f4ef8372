export type ForegroundMessagePush = {
  id: string;
  kind: "message" | "group_message";
  title: string;
  body: string;
  url: string;
  tag: string;
  senderId: string;
  groupId?: string;
};

export function parseForegroundMessagePush(value: unknown): ForegroundMessagePush | null {
  if (!value || typeof value !== "object") return null;
  const data = value as Record<string, unknown>;
  if (
    typeof data["id"] !== "string" ||
    typeof data["title"] !== "string" ||
    typeof data["body"] !== "string" ||
    typeof data["url"] !== "string" ||
    typeof data["tag"] !== "string" ||
    typeof data["senderId"] !== "string"
  )
    return null;
  if (data["kind"] === "message")
    return {
      id: data["id"],
      kind: "message",
      title: data["title"],
      body: data["body"],
      url: data["url"],
      tag: data["tag"],
      senderId: data["senderId"],
    };
  if (data["kind"] === "group_message" && typeof data["groupId"] === "string")
    return {
      id: data["id"],
      kind: "group_message",
      title: data["title"],
      body: data["body"],
      url: data["url"],
      tag: data["tag"],
      senderId: data["senderId"],
      groupId: data["groupId"],
    };
  return null;
}

export function foregroundNotificationHistoryId(push: ForegroundMessagePush): string {
  return `${push.kind === "message" ? "message" : "group-message"}:${push.id}`;
}
