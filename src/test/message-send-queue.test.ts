import { beforeEach, describe, expect, it } from "vitest";
import {
  enqueueTextMessage,
  getQueuedTextMessages,
  pendingTextMessageStorageKey,
  removeQueuedTextMessage,
} from "@/lib/message-send-queue";

describe("offline text message queue", () => {
  beforeEach(() => {
    localStorage.removeItem(pendingTextMessageStorageKey);
  });

  it("stores messages and keeps conversations separated", () => {
    const first = enqueueTextMessage({
      senderId: "me",
      receiverId: "friend-a",
      body: "あとで送る",
    });
    enqueueTextMessage({ senderId: "me", receiverId: "friend-b", body: "別の相手" });

    expect(getQueuedTextMessages("me", "friend-a")).toEqual([
      expect.objectContaining({
        id: first.id,
        senderId: "me",
        receiverId: "friend-a",
        body: "あとで送る",
      }),
    ]);
  });

  it("removes only the successfully sent item", () => {
    const first = enqueueTextMessage({ senderId: "me", receiverId: "friend-a", body: "一件目" });
    const second = enqueueTextMessage({ senderId: "me", receiverId: "friend-a", body: "二件目" });

    removeQueuedTextMessage(first.id);

    expect(getQueuedTextMessages("me", "friend-a").map((item) => item.id)).toEqual([second.id]);
  });

  it("keeps group conversations separated from each other", () => {
    const first = enqueueTextMessage({ senderId: "me", groupId: "group-a", body: "グループA" });
    enqueueTextMessage({ senderId: "me", groupId: "group-b", body: "グループB" });

    expect(getQueuedTextMessages("me", undefined, "group-a")).toEqual([
      expect.objectContaining({ id: first.id, groupId: "group-a", body: "グループA" }),
    ]);
  });
});
