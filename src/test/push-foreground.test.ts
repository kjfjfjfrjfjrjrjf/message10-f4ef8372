import { describe, expect, it } from "vitest";
import { foregroundNotificationHistoryId, parseForegroundMessagePush } from "@/lib/push-foreground";

describe("foreground push payloads", () => {
  it("accepts a direct message payload and uses the same history ID as Realtime", () => {
    const payload = parseForegroundMessagePush({
      id: "message-id",
      kind: "message",
      title: "フレンド",
      body: "届いたメッセージ",
      url: "/chats?with=sender",
      tag: "chat-sender",
      senderId: "sender",
    });

    expect(payload).toMatchObject({ kind: "message", senderId: "sender" });
    expect(payload && foregroundNotificationHistoryId(payload)).toBe("message:message-id");
  });

  it("accepts group messages and rejects incomplete or unsupported data", () => {
    const payload = parseForegroundMessagePush({
      id: "group-message-id",
      kind: "group_message",
      title: "グループ",
      body: "フレンド: こんにちは",
      url: "/chats?group=group-id",
      tag: "group-group-id",
      senderId: "sender",
      groupId: "group-id",
    });

    expect(payload && foregroundNotificationHistoryId(payload)).toBe(
      "group-message:group-message-id",
    );
    expect(parseForegroundMessagePush({ ...payload, kind: "friend_request" })).toBeNull();
    expect(parseForegroundMessagePush({ kind: "message", id: "missing-fields" })).toBeNull();
  });
});
