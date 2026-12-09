import { describe, expect, it } from "vitest";
import {
  friendHistoryFilter,
  historyCursorFilter,
  reconcileHistoryPage,
  type HistoryCursor,
} from "@/components/MessageTools";
import { historySearchPageRequest } from "@/components/ChatHistorySearch";

type TestMessage = { id: string; created_at: string; body: string };

const sentAt = "2026-12-08T03:00:00.000Z";

describe("chat history loading regressions", () => {
  it("keeps realtime inserts and newer updates when the initial history query resolves", () => {
    const current: TestMessage[] = [
      { id: "00000000-0000-4000-8000-000000000002", created_at: sentAt, body: "realtime insert" },
      { id: "00000000-0000-4000-8000-000000000001", created_at: sentAt, body: "edited live" },
    ];
    const staleFetched: TestMessage[] = [
      { id: "00000000-0000-4000-8000-000000000001", created_at: sentAt, body: "before edit" },
    ];

    expect(reconcileHistoryPage(current, staleFetched, true)).toEqual([
      { id: "00000000-0000-4000-8000-000000000001", created_at: sentAt, body: "edited live" },
      { id: "00000000-0000-4000-8000-000000000002", created_at: sentAt, body: "realtime insert" },
    ]);
  });

  it("preserves live updates for fetched older rows without mixing in another page", () => {
    const current: TestMessage[] = [
      { id: "latest", created_at: "2026-12-08T04:00:00.000Z", body: "newer page" },
      { id: "older", created_at: sentAt, body: "edited over realtime" },
    ];
    const fetched: TestMessage[] = [
      { id: "older", created_at: sentAt, body: "stale query value" },
      { id: "oldest", created_at: "2026-12-08T02:00:00.000Z", body: "older result" },
    ];

    expect(reconcileHistoryPage(current, fetched, false)).toEqual([
      { id: "oldest", created_at: "2026-12-08T02:00:00.000Z", body: "older result" },
      { id: "older", created_at: sentAt, body: "edited over realtime" },
    ]);
  });

  it("uses the ID as the strict tie-breaker for a descending timestamp cursor", () => {
    const cursor: HistoryCursor = {
      created_at: sentAt,
      id: "00000000-0000-4000-8000-000000000002",
    };
    expect(historyCursorFilter(cursor)).toBe(
      `created_at.lt.${sentAt},and(created_at.eq.${sentAt},id.lt.${cursor.id})`,
    );
    const tiedRows = [
      "00000000-0000-4000-8000-000000000001",
      "00000000-0000-4000-8000-000000000002",
      "00000000-0000-4000-8000-000000000003",
    ];
    const descendingPage = [...tiedRows].sort((a, b) => b.localeCompare(a));
    expect(descendingPage.slice(0, 2)).toEqual([tiedRows[2], tiedRows[1]]);
    expect(tiedRows.filter((id) => id < cursor.id)).toEqual([tiedRows[0]]);
  });

  it("combines the friend conversation and older-page cursor in one filter", () => {
    const cursor: HistoryCursor = { created_at: sentAt, id: "message-id" };

    expect(friendHistoryFilter("me", "friend")).toBe(
      "and(sender_id.eq.me,receiver_id.eq.friend),and(sender_id.eq.friend,receiver_id.eq.me)",
    );
    expect(friendHistoryFilter("me", "friend", cursor)).toBe(
      `and(or(and(sender_id.eq.me,receiver_id.eq.friend),and(sender_id.eq.friend,receiver_id.eq.me)),or(${historyCursorFilter(cursor)}))`,
    );
  });
});

describe("chat history search pagination snapshot", () => {
  it("uses the submitted filters and current page offset when draft filters have changed", () => {
    const submitted = { term: "invoice", senderId: "sender-a" };
    const draft = { term: "receipt", senderId: "sender-b", attachmentKind: "image" as const };

    expect(historySearchPageRequest(false, 30, submitted, draft)).toEqual({
      filters: submitted,
      offset: 30,
    });
  });

  it("uses current draft filters from offset zero only for a new submission", () => {
    const draft = { term: "receipt", fromDay: "2026-12-01" };
    expect(historySearchPageRequest(true, 60, { term: "invoice" }, draft)).toEqual({
      filters: draft,
      offset: 0,
    });
    expect(historySearchPageRequest(false, 60, null, draft)).toBeNull();
  });
});
