import { beforeEach, describe, expect, it } from "vitest";
import {
  isGroupMessageUnread,
  newestCursor,
  readNotifiedCursor,
  writeNotifiedCursor,
} from "@/lib/push-catchup";

class MemoryStorage implements Storage {
  private data = new Map<string, string>();
  get length() {
    return this.data.size;
  }
  clear() {
    this.data.clear();
  }
  getItem(key: string) {
    return this.data.get(key) ?? null;
  }
  key(index: number) {
    return [...this.data.keys()][index] ?? null;
  }
  removeItem(key: string) {
    this.data.delete(key);
  }
  setItem(key: string, value: string) {
    this.data.set(key, value);
  }
}

let store: MemoryStorage;

beforeEach(() => {
  store = new MemoryStorage();
});

describe("catch-up cursor", () => {
  it("keeps one cursor per user", () => {
    writeNotifiedCursor("user-a", new Date("2026-12-10T00:00:00.000Z"), store);
    writeNotifiedCursor("user-b", new Date("2026-12-10T01:00:00.000Z"), store);

    expect(readNotifiedCursor("user-a", store)).toBe("2026-12-10T00:00:00.000Z");
    expect(readNotifiedCursor("user-b", store)).toBe("2026-12-10T01:00:00.000Z");
  });

  it("returns null before the first catch-up", () => {
    expect(readNotifiedCursor("user-a", store)).toBeNull();
  });
});

describe("which messages a catch-up may announce", () => {
  it("does not treat a group message read after it arrived as unread", () => {
    expect(isGroupMessageUnread("2026-12-10T00:00:00.000Z", "2026-12-10T00:05:00.000Z")).toBe(
      false,
    );
  });

  it("treats a group message that arrived after the last read as unread", () => {
    expect(isGroupMessageUnread("2026-12-10T00:05:00.000Z", "2026-12-10T00:00:00.000Z")).toBe(true);
  });

  it("treats every group message as unread when the group was never read", () => {
    expect(isGroupMessageUnread("2026-12-10T00:00:00.000Z", null)).toBe(true);
  });

  it("moves the cursor to the newest message so nothing is announced twice", () => {
    expect(
      newestCursor([
        { created_at: "2026-12-10T00:00:00.000Z" },
        { created_at: "2026-12-10T02:00:00.000Z" },
        { created_at: "2026-12-10T01:00:00.000Z" },
      ]),
    ).toBe("2026-12-10T02:00:00.000Z");
  });

  it("has no cursor when nothing was fetched", () => {
    expect(newestCursor([])).toBeNull();
  });

  it("ignores a message with an unreadable date", () => {
    expect(newestCursor([{ created_at: "not a date" }])).toBeNull();
  });
});
