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
  it("formats timestamps, participants, body, and attachment filename as CSV", () => {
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
      '日時,送信者,本文,添付ファイル\r\n2026-12-07 03:04:05 UTC,アリス,"こんにちは\n次の行",旅行写真.jpg\r\n',
    );
    expect(result).not.toContain("private-storage");
    expect(result).not.toContain("image/jpeg");
  });

  it("quotes commas, line breaks, and quotes using CSV escaping", () => {
    const result = exportChatHistory([message({ body: '前,中\n「引用」"終わり' })], participantMap);

    expect(result).toContain('"前,中\n「引用」""終わり"');
    expect(result.split("\r\n")).toHaveLength(3);
  });

  it("keeps formula-looking message, name, and attachment cells as text", () => {
    const result = exportChatHistory(
      [
        message({
          body: '=HYPERLINK("https://attacker.invalid","開く")',
          image_path: "alice/private-storage/path-id",
          file_name: "@cmd.csv",
        }),
      ],
      new Map([["alice", "+悪意ある名前"]]),
    );

    expect(result).toContain("'+悪意ある名前");
    expect(result).toContain("'=HYPERLINK");
    expect(result).toContain("'@cmd.csv");
  });

  it("accepts a record of names and does not reveal an unknown sender ID", () => {
    const result = exportChatHistory([message()], { alice: " アリス\nさん " });
    expect(result).toContain("アリス さん,こんにちは,");
    expect(result).not.toContain("unknown-id");
    expect(exportChatHistory([message({ sender_id: "unknown-id" })], {})).toContain(
      ",メンバー,こんにちは,",
    );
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

    expect(result).toContain('アリス,"アルバム：旅行\n海辺の写真",beach.png');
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
    expect(result).toContain("アリス,位置情報を共有しました,");
    expect(result).toContain("アリス,スタンプ機能は終了しました,");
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
    expect(result).not.toContain("private");
    expect(result).toContain(",メッセージは削除されました,\r\n");
  });

  it("neutralizes control characters, bidirectional overrides, and lone surrogates", () => {
    const result = exportChatHistory(
      [message({ body: "行1\r\n\u001B[31m赤\u202Etxt\u202C\u0000\uD800" })],
      { alice: "アリス\u202E\n別人" },
    );
    expect(result).toContain('アリス 別人,"行1\n[31m赤txt\uFFFD"');
    expect(result).not.toContain("\u001B");
    expect(result).not.toContain("\u202E");
    expect(result).not.toContain("\u0000");
    expect(new TextEncoder().encode(result).length).toBeGreaterThan(0);
  });

  it("uses an explicit fallback for invalid timestamps and leaves the input untouched", () => {
    const rows = [message({ created_at: "not a date" })];
    const before = structuredClone(rows);
    expect(exportChatHistory(rows, participantMap)).toContain("日時不明,アリス,こんにちは,");
    expect(rows).toEqual(before);
  });
});

describe("sanitizeChatExportFilename", () => {
  const date = new Date("2026-12-09T12:00:00Z");

  it("removes path traversal, forbidden characters, controls, and extra extensions", () => {
    const result = sanitizeChatExportFilename("../private\\chat:name?.csv\n", date);
    expect(result).toMatch(/-2026-12-09\.csv$/);
    expect(result).not.toMatch(/[\\/:?*\r\n]/);
    expect(result).not.toContain("..");
    expect(result).toContain("private_chat_name_");
  });

  it("provides safe fallback names and protects Windows device names", () => {
    expect(sanitizeChatExportFilename("... ", date)).toBe("chat-history-2026-12-09.csv");
    expect(sanitizeChatExportFilename("CON.csv", date)).toBe("_CON-2026-12-09.csv");
    expect(sanitizeChatExportFilename("report.CSV", date)).toBe("report-2026-12-09.csv");
  });

  it("limits long names without splitting Unicode code points", () => {
    const result = sanitizeChatExportFilename(`${"😀".repeat(150)}.csv`, date);
    expect(Array.from(result.slice(0, result.lastIndexOf("-2026-12-09.csv")))).toHaveLength(120);
    expect(result.endsWith("-2026-12-09.csv")).toBe(true);
  });
});

describe("createChatExportBlob", () => {
  it("creates a browser-saveable UTF-8 CSV Blob with a BOM", async () => {
    const messages = [
      message({ body: "日本語と絵文字😀", file_name: "旅行写真🌅.jpg", image_path: "private" }),
    ];
    const blob = createChatExportBlob(messages, participantMap);
    expect(blob.type).toBe("text/csv;charset=utf-8");
    const bytes = await new Promise<Uint8Array>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
      reader.onerror = () => reject(reader.error);
      reader.readAsArrayBuffer(blob);
    });
    expect(Array.from(bytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
    expect(new TextDecoder().decode(bytes.slice(3))).toBe(
      exportChatHistory(messages, participantMap),
    );
    expect(blob.size).toBe(bytes.length);
  });
});
