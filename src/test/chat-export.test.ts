import { describe, expect, it } from "vitest";
import {
  createChatExportBlob,
  exportChatHistory,
  sanitizeChatExportFilename,
  type ChatExportMessage,
} from "@/lib/chat-export";

const participantMap = new Map([
  ["alice", "アリス"],
  ["bob", "ボブ"],
]);

function message(overrides: Partial<ChatExportMessage> = {}): ChatExportMessage {
  return {
    sender_id: "alice",
    body: "こんにちは",
    created_at: "2026-12-07T03:04:05.000Z",
    ...overrides,
  };
}

describe("exportChatHistory", () => {
  it("formats time, participant, body, and attachment filename as plain text", () => {
    const result = exportChatHistory(
      [
        message({
          body: "  こんにちは\n次の行  ",
          image_path: "alice/private-storage/path-id",
          file_name: "旅行写真.jpg",
        }),
      ],
      participantMap,
    );

    expect(result).toBe(
      "[2026-12-07 03:04:05 UTC] アリス: こんにちは\n  次の行\n  添付ファイル: 旅行写真.jpg\n",
    );
    expect(result).not.toContain("private-storage");
    expect(result).not.toContain("image/jpeg");
  });

  it("accepts a record of names and does not reveal an unknown sender ID", () => {
    const result = exportChatHistory([message()], { alice: " アリス\nさん " });
    expect(result).toContain("] アリス さん: こんにちは");
    expect(result).not.toContain("unknown-id");
    expect(exportChatHistory([message({ sender_id: "unknown-id" })], {})).toContain("] メンバー:");
  });

  it("suppresses note/system payloads and exports album details without internal IDs", () => {
    const result = exportChatHistory(
      [
        message({
          body: `[[soratalk:note:v1]]${JSON.stringify({
            type: "upsert",
            noteId: "11111111-1111-4111-8111-111111111111",
            title: "secret note title",
            body: "secret note body",
          })}`,
        }),
        message({
          body: `[[soratalk:album:v1]]${JSON.stringify({
            albumId: "22222222-2222-4222-8222-222222222222",
            albumName: "旅行",
            caption: "海辺の写真",
          })}`,
          image_path: "storage/private/path",
          file_name: "beach.png",
        }),
        message({ body: '[[soratalk:future-event:v1]]{"secret":"data"}' }),
      ],
      participantMap,
    );

    expect(result).toContain("アリス: アルバム：旅行\n  海辺の写真");
    expect(result).toContain("添付ファイル: beach.png");
    expect(result).not.toContain("noteId");
    expect(result).not.toContain("secret note");
    expect(result).not.toContain("albumId");
    expect(result).not.toContain("22222222");
    expect(result).not.toContain("future-event");
  });

  it("exports safe labels rather than raw coordinates, and labels retired sticker events", () => {
    const result = exportChatHistory(
      [
        message({
          body: '[[soratalk:location:v1]]{"latitude":35.681236,"longitude":139.767125,"accuracyMeters":8}',
        }),
        message({ body: "[[soratalk-sticker:handdrawn-0001]]" }),
      ],
      participantMap,
    );
    expect(result).toContain("位置情報を共有しました");
    expect(result).toContain("スタンプ機能は終了しました");
    expect(result).not.toContain("35.681236");
    expect(result).not.toContain("139.767125");
  });

  it("does not export deleted or revoked message content or filenames", () => {
    const result = exportChatHistory(
      [
        message({
          body: "消された秘密の本文",
          deleted_at: "2026-12-07T04:00:00Z",
          image_path: "private",
          file_name: "secret.png",
        }),
        message({
          body: "取り消された本文",
          revoked_at: "2026-12-07T04:00:00Z",
          image_path: "private",
          file_name: "secret2.png",
        }),
      ],
      participantMap,
    );

    expect(result.match(/メッセージは削除されました/g)).toHaveLength(2);
    expect(result).not.toContain("消された秘密");
    expect(result).not.toContain("取り消された本文");
    expect(result).not.toContain("secret");
    expect(result).not.toContain("添付ファイル");
  });

  it("neutralizes control characters, bidirectional overrides, and lone surrogates", () => {
    const result = exportChatHistory(
      [message({ body: "行1\r\n\u001B[31m赤\u202Etxt\u202C\u0000\uD800" })],
      { alice: "アリス\u202E\n別人" },
    );
    expect(result).toContain("アリス 別人: 行1\n  [31m赤txt\uFFFD");
    expect(result).not.toContain("\u001B");
    expect(result).not.toContain("\u202E");
    expect(result).not.toContain("\u0000");
    expect(new TextEncoder().encode(result).length).toBeGreaterThan(0);
  });

  it("uses an explicit fallback for invalid timestamps and leaves the input untouched", () => {
    const rows = [message({ created_at: "not a date" })];
    const before = structuredClone(rows);
    expect(exportChatHistory(rows, participantMap)).toContain("[日時不明]");
    expect(rows).toEqual(before);
  });
});

describe("sanitizeChatExportFilename", () => {
  it("removes path traversal, forbidden characters, controls, and extra extensions", () => {
    const result = sanitizeChatExportFilename("../private\\chat:name?.csv\n");
    expect(result).toMatch(/\.txt$/);
    expect(result).not.toMatch(/[\\/:?*\r\n]/);
    expect(result).not.toContain("..");
  });

  it("provides safe fallback names and protects Windows device names", () => {
    expect(sanitizeChatExportFilename("... ")).toBe("chat-history.txt");
    expect(sanitizeChatExportFilename("CON.txt")).toBe("_CON.txt");
    expect(sanitizeChatExportFilename("report.TXT")).toBe("report.txt");
  });

  it("limits long names without splitting Unicode code points", () => {
    const result = sanitizeChatExportFilename(`${"😀".repeat(150)}.txt`);
    expect(Array.from(result.slice(0, -4))).toHaveLength(120);
    expect(result.endsWith(".txt")).toBe(true);
  });
});

describe("createChatExportBlob", () => {
  it("creates a browser-saveable UTF-8 plain-text Blob", async () => {
    const blob = createChatExportBlob([message()], participantMap);
    expect(blob.type).toBe("text/plain;charset=utf-8");
    const text = exportChatHistory([message()], participantMap);
    expect(blob.size).toBe(new TextEncoder().encode(text).length);
  });
});
