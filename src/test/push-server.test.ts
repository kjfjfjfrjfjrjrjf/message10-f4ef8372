import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  buildPushHTTPRequest: vi.fn(),
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: mocks.from },
}));
vi.mock("@pushforge/builder", () => ({ buildPushHTTPRequest: mocks.buildPushHTTPRequest }));

type QueryResult = { data?: unknown; error?: unknown };

let insertedKeys: Set<string>;
let removedSubIds: Set<string>;

function query(table: string, result: QueryResult) {
  let currentResult = result;
  let equality: [string, unknown] | null = null;
  let deleting = false;
  const q = {
    select: vi.fn(() => q),
    eq: vi.fn((column: string, value: unknown) => {
      equality = [column, value];
      return q;
    }),
    maybeSingle: vi.fn(() => {
      if (table === "push_sent" && equality?.[0] === "key") {
        const key = String(equality[1]);
        currentResult = { data: insertedKeys.has(key) ? { key } : null, error: null };
      }
      return q;
    }),
    insert: vi.fn((row: { key?: string }) => {
      if (table === "push_sent" && row.key) {
        if (insertedKeys.has(row.key)) currentResult = { data: null, error: { code: "23505" } };
        else {
          insertedKeys.add(row.key);
          currentResult = { data: null, error: null };
        }
      }
      return q;
    }),
    delete: vi.fn(() => {
      deleting = true;
      return q;
    }),
    is: vi.fn(() => q),
    neq: vi.fn(() => q),
    gt: vi.fn(() => q),
    then: vi.fn((resolve, reject) => {
      if (deleting && table === "push_sent" && equality?.[0] === "key") {
        insertedKeys.delete(String(equality[1]));
        currentResult = { data: null, error: null };
      }
      if (deleting && table === "push_subscriptions" && equality?.[0] === "id") {
        removedSubIds.add(String(equality[1]));
        currentResult = { data: null, error: null };
      }
      return Promise.resolve(currentResult).then(resolve, reject);
    }),
  };
  return q;
}

let push: typeof import("@/lib/push.server");
let queryResults: Record<string, QueryResult>;

beforeEach(async () => {
  vi.resetModules();
  vi.resetAllMocks();
  insertedKeys = new Set();
  removedSubIds = new Set();
  vi.stubEnv("VAPID_PRIVATE_JWK", "test-jwk");
  queryResults = {
    notification_settings: { data: null, error: null },
    friend_mutes: { data: null, error: null },
    push_subscriptions: {
      data: [{ id: "sub-1", endpoint: "https://push.test/endpoint", p256dh: "p", auth: "a" }],
      error: null,
    },
    push_sent: { data: null, error: null },
  };
  mocks.from.mockImplementation((table: string) =>
    query(table, queryResults[table] ?? { data: null, error: null }),
  );
  mocks.buildPushHTTPRequest.mockResolvedValue({
    endpoint: "https://push.test/endpoint",
    headers: {},
    body: "payload",
  });
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, status: 201 }));
  push = await import("@/lib/push.server");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const options = {
  userId: "recipient",
  fromUserId: "sender",
  category: "calls" as const,
  payload: { title: "Incoming call", body: "Call", url: "/", tag: "call" },
  dedupeKey: "call-event-1",
};

describe("push preference read failures", () => {
  it("suppresses push and leaves the dedupe key available when settings lookup fails", async () => {
    queryResults["notification_settings"] = {
      data: null,
      error: new Error("settings unavailable"),
    };

    expect(await push.sendPushToUser(options)).toBe(0);
    expect(mocks.from.mock.calls.map(([table]) => table)).toEqual(["notification_settings"]);
    expect(mocks.buildPushHTTPRequest).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("suppresses push and leaves the dedupe key available when mute lookup fails", async () => {
    queryResults["friend_mutes"] = { data: null, error: new Error("mutes unavailable") };

    expect(await push.sendPushToUser(options)).toBe(0);
    expect(mocks.from.mock.calls.map(([table]) => table)).toEqual([
      "notification_settings",
      "friend_mutes",
    ]);
    expect(mocks.buildPushHTTPRequest).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("suppresses push and leaves the dedupe key available when subscription lookup fails", async () => {
    queryResults["push_subscriptions"] = {
      data: null,
      error: new Error("subscriptions unavailable"),
    };

    expect(await push.sendPushToUser(options)).toBe(0);
    expect(mocks.from.mock.calls.map(([table]) => table)).toEqual([
      "notification_settings",
      "friend_mutes",
      "push_subscriptions",
    ]);
    expect(mocks.buildPushHTTPRequest).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("claims a per-device dedupe key only after required reads succeed", async () => {
    expect(await push.sendPushToUser(options)).toBe(1);
    expect(mocks.from.mock.calls.map(([table]) => table)).toEqual([
      "notification_settings",
      "friend_mutes",
      "push_subscriptions",
      "push_sent",
      "push_sent",
    ]);
    expect(insertedKeys.has("call-event-1:device:sub-1")).toBe(true);
    expect(mocks.buildPushHTTPRequest).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("sends generic message text when the recipient hides notification content", async () => {
    queryResults["notification_settings"] = {
      data: { hide_content: true, ringtone: true, messages: true },
      error: null,
    };
    await push.sendPushToUser({
      ...options,
      category: "messages",
      payload: {
        title: "特定の友人・グループ名",
        body: "秘密のメッセージ本文",
        url: "/chats?with=private-user",
        tag: "chat-private-user",
      },
    });

    const payload = mocks.buildPushHTTPRequest.mock.calls[0]?.[0]?.message?.payload;
    expect(payload).toMatchObject({ title: "新しいメッセージ", body: "メッセージが届きました" });
    expect(JSON.stringify(payload)).not.toContain("秘密のメッセージ本文");
    expect(JSON.stringify(payload)).not.toContain("特定の友人・グループ名");
  });

  it("suppresses push messages for an enabled all-day account quiet interval", async () => {
    queryResults["notification_settings"] = {
      data: {
        quiet_hours_enabled: true,
        quiet_hours_start: "00:00",
        quiet_hours_end: "00:00",
        quiet_hours_days: [0, 1, 2, 3, 4, 5, 6],
        quiet_hours_timezone: "Asia/Tokyo",
      },
      error: null,
    };

    expect(await push.sendPushToUser({ ...options, category: "messages" })).toBe(0);
    expect(mocks.from.mock.calls.map(([table]) => table)).toEqual(["notification_settings"]);
    expect(mocks.buildPushHTTPRequest).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("preserves event keys written by the old global-dedupe implementation", async () => {
    insertedKeys.add(options.dedupeKey);

    expect(await push.sendPushToUser(options)).toBe(0);
    expect(mocks.buildPushHTTPRequest).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("removes the device subscription when the push service reports it gone", async () => {
    const logWarn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 410 }));

    expect(await push.sendPushToUser(options)).toBe(0);
    expect(removedSubIds.has("sub-1")).toBe(true);
    expect(insertedKeys.has("call-event-1:device:sub-1")).toBe(false);
    expect(logWarn).toHaveBeenCalledOnce();
  });

  it("does not remove a subscription for a temporary server failure", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: false, status: 500, text: async () => "busy" }),
    );

    expect(await push.sendPushToUser(options)).toBe(0);
    expect(removedSubIds.size).toBe(0);
  });

  it("retries only the device whose previous delivery failed", async () => {
    queryResults["push_subscriptions"] = {
      data: [
        { id: "sub-1", endpoint: "https://push.test/one", p256dh: "p", auth: "a" },
        { id: "sub-2", endpoint: "https://push.test/two", p256dh: "p", auth: "a" },
      ],
      error: null,
    };
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValueOnce(new Error("temporary network failure")).mockResolvedValue({
        ok: true,
        status: 201,
      }),
    );

    expect(await push.sendPushToUser(options)).toBe(1);
    expect(insertedKeys.has("call-event-1:device:sub-1")).toBe(false);
    expect(insertedKeys.has("call-event-1:device:sub-2")).toBe(true);
    expect(await push.sendPushToUser(options)).toBe(1);
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(insertedKeys.has("call-event-1:device:sub-1")).toBe(true);
  });
});
