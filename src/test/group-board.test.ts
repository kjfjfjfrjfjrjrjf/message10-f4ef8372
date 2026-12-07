import { describe, expect, it } from "vitest";
import {
  MAX_ALBUM_CAPTION_LENGTH,
  MAX_ALBUM_NAME_LENGTH,
  MAX_DB_BODY_LENGTH,
  MAX_NOTE_BODY_LENGTH,
  MAX_NOTE_TITLE_LENGTH,
  decodeAlbumMetadata,
  decodeNoteEvent,
  encodeAlbumMetadata,
  encodeNoteEvent,
  foldNoteEvents,
} from "@/lib/group-board";

const NOTE_ID = "123e4567-e89b-42d3-a456-426614174000";
const OTHER_NOTE_ID = "987e6543-e21b-43d2-b654-123456789abc";
const ALBUM_ID = "550e8400-e29b-41d4-a716-446655440000";
const NOTE_PREFIX = "[[soratalk:note:v1]]";
const ALBUM_PREFIX = "[[soratalk:album:v1]]";

describe("group board payloads", () => {
  it("round-trips Japanese note upserts and explicit delete tombstones", () => {
    const upsert = {
      type: "upsert",
      noteId: NOTE_ID,
      title: "買い物メモ",
      body: "牛乳を買う\n卵も忘れずに",
    } as const;
    const deleteEvent = { type: "delete", noteId: NOTE_ID, tombstone: true } as const;
    const encodedUpsert = encodeNoteEvent(upsert);
    const encodedDelete = encodeNoteEvent(deleteEvent);

    expect(encodedUpsert).toMatch(/^\[\[soratalk:note:v1\]\]/);
    expect(decodeNoteEvent(encodedUpsert)).toEqual(upsert);
    expect(decodeNoteEvent(encodedDelete)).toEqual(deleteEvent);
    expect(encodedUpsert!.length).toBeLessThanOrEqual(MAX_DB_BODY_LENGTH);
  });

  it("round-trips album metadata without embedding photo data", () => {
    const album = { albumId: ALBUM_ID, albumName: "春の遠足", caption: "桜の下で撮った写真" };
    const encoded = encodeAlbumMetadata(album);

    expect(encoded).toMatch(/^\[\[soratalk:album:v1\]\]/);
    expect(decodeAlbumMetadata(encoded)).toEqual(album);
    expect(decodeNoteEvent(encoded)).toBeNull();
    expect(encoded!.length).toBeLessThanOrEqual(MAX_DB_BODY_LENGTH);
  });

  it("does not mistake normal or malformed messages for board payloads", () => {
    expect(decodeNoteEvent("今日はいい天気です")).toBeNull();
    expect(decodeAlbumMetadata("写真を共有します")).toBeNull();
    expect(decodeNoteEvent(`${NOTE_PREFIX}本文です`)).toBeNull();
    expect(decodeNoteEvent(`${NOTE_PREFIX}{broken`)).toBeNull();
    expect(decodeNoteEvent(`${NOTE_PREFIX}{"type":"unknown"}`)).toBeNull();
    expect(
      decodeNoteEvent(
        `${NOTE_PREFIX}{"type":"delete","noteId":"${NOTE_ID}","tombstone":true,"extra":1}`,
      ),
    ).toBeNull();
    expect(decodeAlbumMetadata(`${ALBUM_PREFIX}{broken`)).toBeNull();
    expect(
      decodeAlbumMetadata(`${ALBUM_PREFIX}{"albumId":"${ALBUM_ID}","albumName":"x"}`),
    ).toBeNull();
    expect(decodeNoteEvent(`${ALBUM_PREFIX}{}`)).toBeNull();
  });

  it("validates UUIDs and rejects text beyond per-field character limits", () => {
    expect(
      encodeNoteEvent({ type: "delete", noteId: "not-a-uuid", tombstone: true } as never),
    ).toBeNull();
    expect(
      encodeNoteEvent({
        type: "delete",
        noteId: "00000000-0000-0000-0000-000000000000",
        tombstone: true,
      } as never),
    ).toBeNull();
    expect(
      encodeNoteEvent({ type: "upsert", noteId: NOTE_ID, title: "", body: "x" } as never),
    ).toBeNull();
    expect(
      encodeNoteEvent({
        type: "upsert",
        noteId: NOTE_ID,
        title: "あ".repeat(MAX_NOTE_TITLE_LENGTH + 1),
        body: "本文",
      } as never),
    ).toBeNull();
    expect(
      encodeNoteEvent({
        type: "upsert",
        noteId: NOTE_ID,
        title: "タイトル",
        body: "あ".repeat(MAX_NOTE_BODY_LENGTH + 1),
      } as never),
    ).toBeNull();
    expect(
      encodeAlbumMetadata({
        albumId: ALBUM_ID,
        albumName: "あ".repeat(MAX_ALBUM_NAME_LENGTH + 1),
        caption: "",
      }),
    ).toBeNull();
    expect(
      encodeAlbumMetadata({
        albumId: ALBUM_ID,
        albumName: "アルバム",
        caption: "あ".repeat(MAX_ALBUM_CAPTION_LENGTH + 1),
      }),
    ).toBeNull();
    expect(
      decodeNoteEvent(`${NOTE_PREFIX}{"type":"delete","noteId":"invalid","tombstone":true}`),
    ).toBeNull();
    expect(
      decodeAlbumMetadata(`${ALBUM_PREFIX}{"albumId":"invalid","albumName":"x","caption":""}`),
    ).toBeNull();
  });

  it("keeps encoded payloads within 1000 characters and rejects oversized input", () => {
    let exactBoundary: string | null = null;
    for (let emojiCount = 0; emojiCount <= MAX_NOTE_BODY_LENGTH; emojiCount += 1) {
      const event = {
        type: "upsert" as const,
        noteId: NOTE_ID,
        title: "題".repeat(MAX_NOTE_TITLE_LENGTH - 10),
        body: "😀".repeat(emojiCount) + "あ".repeat(MAX_NOTE_BODY_LENGTH - emojiCount),
      };
      const encoded = encodeNoteEvent(event);
      if (encoded?.length === MAX_DB_BODY_LENGTH) {
        exactBoundary = encoded;
        break;
      }
      if (encoded) expect(encoded.length).toBeLessThan(MAX_DB_BODY_LENGTH);
    }

    expect(exactBoundary).not.toBeNull();
    expect(exactBoundary!.length).toBe(MAX_DB_BODY_LENGTH);
    expect(decodeNoteEvent(exactBoundary)).not.toBeNull();
    expect(
      encodeNoteEvent({
        type: "upsert",
        noteId: NOTE_ID,
        title: "題".repeat(MAX_NOTE_TITLE_LENGTH),
        body: "😀".repeat(MAX_NOTE_BODY_LENGTH),
      }),
    ).toBeNull();
    expect(decodeNoteEvent(`${exactBoundary}x`)).toBeNull();
    expect(decodeNoteEvent("x".repeat(MAX_DB_BODY_LENGTH + 1))).toBeNull();
    expect(decodeAlbumMetadata("x".repeat(MAX_DB_BODY_LENGTH + 1))).toBeNull();
  });

  it("applies chronological upserts and deletes, including deletion and recreation", () => {
    const events = [
      { type: "upsert", noteId: NOTE_ID, title: "最初", body: "v1" },
      { type: "upsert", noteId: OTHER_NOTE_ID, title: "別ノート", body: "残る" },
      { type: "upsert", noteId: NOTE_ID, title: "更新", body: "v2" },
      { type: "delete", noteId: NOTE_ID, tombstone: true },
      { type: "upsert", noteId: NOTE_ID, title: "再作成", body: "v3" },
      { type: "delete", noteId: OTHER_NOTE_ID, tombstone: true },
    ] as const;

    expect(foldNoteEvents(events)).toEqual([{ noteId: NOTE_ID, title: "再作成", body: "v3" }]);
    expect(
      foldNoteEvents([
        { type: "upsert", noteId: NOTE_ID, title: "作成", body: "本文" },
        { type: "delete", noteId: NOTE_ID, tombstone: true },
      ]),
    ).toEqual([]);
  });
});
