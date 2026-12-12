import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  rpc: vi.fn(),
  buildPushHTTPRequest: vi.fn(),
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: mocks.from, rpc: mocks.rpc },
}));
vi.mock("@pushforge/builder", () => ({ buildPushHTTPRequest: mocks.buildPushHTTPRequest }));

type QueryResult = { data?: unknown; error?: unknown };
type DeviceStatus = {
  user_id: string;
  consecutive_failures: number;
  last_error_status: number | null;
};

let insertedKeys: Set<string>;
let removedSubIds: Set<string>;
let deviceStatus: Map<string, DeviceStatus>;
let statusTableMissing: boolean;
let claimInsertError: { code: string; message: string } | null;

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
      if (table === "push_subscriptions" && Array.isArray(currentResult.data)) {
        currentResult = { data: currentResult.data[0] ?? null, error: currentResult.error };
      }
      if (table === "push_sent" && equality?.[0] === "key") {
        const key = String(equality[1]);
        currentResult = { data: insertedKeys.has(key) ? { key } : null, error: null };
      }
      if (table === "push_device_status") {
        if (statusTableMissing)
          currentResult = {
            data: null,
            error: {
              code: "42P01",
              message: 'relation "public.push_device_status" does not exist',
            },
          };
        else {
          const row = deviceStatus.get(String(equality?.[1]));
          currentResult = {
            data: row ? { consecutive_failures: row.consecutive_failures } : null,
            error: null,
          };
        }
      }
      return q;
    }),
    insert: vi.fn((row: { key?: string }) => {
      if (table === "push_sent" && row.key) {
        if (claimInsertError) currentResult = { data: null, error: claimInsertError };
        else if (insertedKeys.has(row.key))
          currentResult = { data: null, error: { code: "23505" } };
        else {
          insertedKeys.add(row.key);
          currentResult = { data: null, error: null };
        }
      }
      return q;
    }),
    upsert: vi.fn((row: { subscription_id: string } & DeviceStatus) => {
      if (table === "push_device_status") {
        if (statusTableMissing)
          currentResult = {
            data: null,
            error: {
              code: "42P01",
              message: 'relation "public.push_device_status" does not exist',
            },
          };
        else {
          deviceStatus.set(row.subscription_id, {
            user_id: row.user_id,
            consecutive_failures: row.consecutive_failures,
            last_error_status: row.last_error_status,
          });
          currentResult = { data: null, error: null };
        }
      }
      return q;
    }),
    delete: vi.fn(() => {
      deleting = true;
      return q;
    }),
    like: vi.fn(() => q),
    order: vi.fn(() => q),
    limit: vi.fn(() => q),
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
  deviceStatus = new Map();
  statusTableMissing = false;
  claimInsertError = null;
  vi.stubEnv("VAPID_PRIVATE_JWK", "test-jwk");
  queryResults = {
    notification_settings: { data: null, error: null },
    friend_mutes: { data: null, error: null },
    push_subscriptions: {
      data: [{ id: "sub-1", endpoint: "https://fcm.googleapis.com/fcm/send/endpoint", p256dh: "p", auth: "a" }],
      error: null,
    },
    push_sent: { data: null, error: null },
  };
  mocks.from.mockImplementation((table: string) =>
    query(table, queryResults[table] ?? { data: null, error: null }),
  );
  mocks.rpc.mockImplementation(
    async (
      _name: string,
      args: { _subscription_id: string; _user_id: string; _error_status: number | null },
    ) => {
      if (statusTableMissing)
        return {
          data: null,
          error: { code: "42883", message: "function public.record_push_failure does not exist" },
        };
      const previous = deviceStatus.get(args._subscription_id);
      const failures = (previous?.consecutive_failures ?? 0) + 1;
      deviceStatus.set(args._subscription_id, {
        user_id: args._user_id,
        consecutive_failures: failures,
        last_error_status: args._error_status,
      });
      return { data: failures, error: null };
    },
  );
  mocks.buildPushHTTPRequest.mockImplementation(
    async (request: { subscription: { endpoint: string } }) => ({
      endpoint: request.subscription.endpoint,
      headers: {},
      body: "payload",
    }),
  );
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
    expect(mocks.from.mock.calls.slice(0, 4).map(([table]) => table)).toEqual([
      "notification_settings",
      "friend_mutes",
      "push_subscriptions",
      "push_sent",
    ]);
    expect(insertedKeys.has("call-event-1:device:sub-1")).toBe(true);
    expect(mocks.buildPushHTTPRequest).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("uses no application four-week TTL limit for messages while calls expire in 60 seconds", async () => {
    expect(
      await push.sendPushToUser({
        ...options,
        category: "messages",
        dedupeKey: "message-ttl",
      }),
    ).toBe(1);
    const messageTtl = mocks.buildPushHTTPRequest.mock.calls[0]?.[0]?.message?.options?.ttl;
    expect(messageTtl).toBeGreaterThan(2419200);

    mocks.buildPushHTTPRequest.mockClear();
    expect(
      await push.sendPushToUser({
        ...options,
        category: "calls",
        dedupeKey: "call-ttl",
      }),
    ).toBe(1);
    const callTtl = mocks.buildPushHTTPRequest.mock.calls[0]?.[0]?.message?.options?.ttl;
    expect(callTtl).toBe(60);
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

  it("pauses a device after five failures in a row", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const rejected = vi.fn().mockResolvedValue({ ok: false, status: 400, text: async () => "bad" });
    vi.stubGlobal("fetch", rejected);

    for (let attempt = 0; attempt < 5; attempt++) {
      expect(await push.sendPushToUser(options)).toBe(0);
    }
    expect(rejected).toHaveBeenCalledTimes(5);

    // The sixth send must not hit the push service again for this device.
    expect(await push.sendPushToUser(options)).toBe(0);
    expect(rejected).toHaveBeenCalledTimes(5);
    expect(deviceStatus.get("sub-1")?.consecutive_failures).toBe(5);
    expect(deviceStatus.get("sub-1")?.last_error_status).toBe(400);
  });

  it("clears the failure count after a successful delivery", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 400, text: async () => "bad" })
      .mockResolvedValue({ ok: true, status: 201 });
    vi.stubGlobal("fetch", fetchMock);

    expect(await push.sendPushToUser({ ...options, dedupeKey: "first" })).toBe(0);
    expect(deviceStatus.get("sub-1")?.consecutive_failures).toBe(1);
    expect(await push.sendPushToUser({ ...options, dedupeKey: "second" })).toBe(1);
    expect(deviceStatus.get("sub-1")?.consecutive_failures).toBe(0);
    expect([...insertedKeys].some((key) => key.startsWith("pushdev:"))).toBe(false);
  });

  it("retries only the device whose previous delivery failed", async () => {
    queryResults["push_subscriptions"] = {
      data: [
        { id: "sub-1", endpoint: "https://fcm.googleapis.com/fcm/send/one", p256dh: "p", auth: "a" },
        { id: "sub-2", endpoint: "https://fcm.googleapis.com/fcm/send/two", p256dh: "p", auth: "a" },
      ],
      error: null,
    };
    vi.spyOn(console, "error").mockImplementation(() => {});
    let firstDeviceAttempts = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (url: string) => {
        // The first device rejects the request once, then accepts it.
        if (url === "https://fcm.googleapis.com/fcm/send/one" && firstDeviceAttempts++ === 0)
          return { ok: false, status: 400, text: async () => "bad key" };
        return { ok: true, status: 201 };
      }),
    );

    expect(await push.sendPushToUser(options)).toBe(1);
    expect(insertedKeys.has("call-event-1:device:sub-1")).toBe(false);
    expect(insertedKeys.has("call-event-1:device:sub-2")).toBe(true);
    expect(await push.sendPushToUser(options)).toBe(1);
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(insertedKeys.has("call-event-1:device:sub-1")).toBe(true);
  });

  it("reports a paused device to the app from its status row", async () => {
    deviceStatus.set("sub-1", {
      user_id: "recipient",
      consecutive_failures: 5,
      last_error_status: 400,
    });

    expect(await push.deviceDeliveryHealth("recipient", "https://fcm.googleapis.com/fcm/send/endpoint")).toEqual({
      failures: 5,
      paused: true,
    });
  });

  it("still sends when the claim row cannot be stored for a reason other than a duplicate", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    claimInsertError = { code: "42703", message: "column key does not exist" };

    expect(await push.sendPushToUser(options)).toBe(1);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("keeps sending when the device status table is not migrated yet", async () => {
    const logError = vi.spyOn(console, "error").mockImplementation(() => {});
    statusTableMissing = true;

    expect(await push.sendPushToUser(options)).toBe(1);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(
      logError.mock.calls.some(([message]) => String(message).includes("status table missing")),
    ).toBe(true);

    // The next send must not wait on the missing table again.
    expect(await push.sendPushToUser({ ...options, dedupeKey: "call-event-2" })).toBe(1);
  });
});

describe("push endpoint allowlist", () => {
  it("accepts real push services and rejects lookalike addresses", async () => {
    const { isAllowedPushEndpoint } = await import("@/lib/push.server");
    expect(isAllowedPushEndpoint("https://fcm.googleapis.com/fcm/send/x")).toBe(true);
    expect(isAllowedPushEndpoint("https://web.push.apple.com/abc")).toBe(true);
    expect(isAllowedPushEndpoint("https://evil.example\\.push.apple.com/x")).toBe(false);
    expect(isAllowedPushEndpoint("https://evil.example/x")).toBe(false);
  });
});
