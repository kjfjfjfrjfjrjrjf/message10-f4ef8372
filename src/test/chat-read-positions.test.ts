import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  loadChatReadPosition,
  saveChatReadPosition,
  type ChatReadPosition,
} from "@/lib/chat-read-positions";

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  from: vi.fn(),
  select: vi.fn(),
  eq: vi.fn(),
  maybeSingle: vi.fn(),
  upsert: vi.fn(),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { getUser: mocks.getUser },
    from: mocks.from,
  },
}));

const migrationPath = path.resolve(
  process.cwd(),
  "drizzle/migrations/0007_chat_read_positions.sql",
);

describe("chat read positions adapter", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.from.mockReturnValue({ select: mocks.select, upsert: mocks.upsert });
    mocks.select.mockReturnValue({ eq: mocks.eq });
    mocks.eq.mockReturnValue({ eq: mocks.eq, maybeSingle: mocks.maybeSingle });
    mocks.getUser.mockResolvedValue({ data: { user: { id: "user-1" } }, error: null });
    mocks.upsert.mockResolvedValue({ error: null });
  });

  it("loads a typed position for a conversation", async () => {
    mocks.maybeSingle.mockResolvedValue({
      data: {
        user_id: "user-1",
        conversation_type: "group",
        conversation_id: "group-1",
        last_read_message_id: "message-7",
        last_read_at: "2026-12-09T12:00:00.000Z",
      },
      error: null,
    });

    const position: ChatReadPosition | null = await loadChatReadPosition("group", "group-1");
    expect(position).toEqual({
      conversationType: "group",
      conversationId: "group-1",
      lastReadMessageId: "message-7",
      lastReadAt: "2026-12-09T12:00:00.000Z",
    });
    expect(mocks.from).toHaveBeenCalledWith("chat_read_positions");
    expect(mocks.eq).toHaveBeenCalledWith("conversation_type", "group");
    expect(mocks.eq).toHaveBeenCalledWith("conversation_id", "group-1");
  });

  it("returns null when the signed-in user has no saved position", async () => {
    mocks.maybeSingle.mockResolvedValue({ data: null, error: null });
    await expect(loadChatReadPosition("friend", "friend-1")).resolves.toBeNull();
  });

  it("upserts with the authenticated user and composite conflict key", async () => {
    await saveChatReadPosition("friend", "friend-1", "message-9", new Date("2026-12-09T12:34:56Z"));
    expect(mocks.upsert).toHaveBeenCalledWith(
      {
        user_id: "user-1",
        conversation_type: "friend",
        conversation_id: "friend-1",
        last_read_message_id: "message-9",
        last_read_at: "2026-12-09T12:34:56.000Z",
      },
      { onConflict: "user_id,conversation_type,conversation_id" },
    );
  });

  it("rejects invalid conversation identifiers and malformed timestamps", async () => {
    await expect(loadChatReadPosition("friend", " ")).rejects.toThrow("会話ID");
    await expect(saveChatReadPosition("group", "group-1", null, "not-a-date")).rejects.toThrow(
      "既読日時",
    );
  });
});

describe("chat read positions migration constraints", () => {
  const sql = readFileSync(migrationPath, "utf8");

  it("defines the required columns, conversation kinds, and per-user composite key", () => {
    expect(sql).toMatch(/user_id\s+uuid\s+NOT NULL\s+REFERENCES public\.profiles\(id\)/i);
    expect(sql).toMatch(
      /conversation_type\s+text\s+NOT NULL\s+CHECK\s*\(conversation_type IN \('friend',\s*'group'\)\)/i,
    );
    expect(sql).toMatch(/conversation_id\s+uuid\s+NOT NULL/i);
    expect(sql).toMatch(/last_read_message_id\s+uuid/i);
    expect(sql).toMatch(/last_read_at\s+timestamptz\s+NOT NULL/i);
    expect(sql).toMatch(/PRIMARY KEY\s*\(user_id,\s*conversation_type,\s*conversation_id\)/i);
  });

  it("enables RLS and grants only own-row select, insert, and update to authenticated", () => {
    expect(sql).toMatch(/ENABLE ROW LEVEL SECURITY/i);
    expect(sql).toMatch(
      /GRANT SELECT, INSERT, UPDATE ON TABLE public\.chat_read_positions TO authenticated/i,
    );
    expect(sql).toMatch(/FOR SELECT TO authenticated\s+USING \(user_id = auth\.uid\(\)\)/i);
    expect(sql).toMatch(/FOR INSERT TO authenticated\s+WITH CHECK \(user_id = auth\.uid\(\)\)/i);
    expect(sql).toMatch(
      /FOR UPDATE TO authenticated\s+USING \(user_id = auth\.uid\(\)\)\s+WITH CHECK \(user_id = auth\.uid\(\)\)/i,
    );
    expect(sql).not.toMatch(/GRANT[^;]*\bDELETE\b/i);
    expect(sql).not.toMatch(/FOR DELETE\b/i);
  });
});
