import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  results: [] as unknown[],
  queries: [] as Array<Record<string, unknown>>,
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: mocks.from,
    auth: { getSession: vi.fn(), onAuthStateChange: vi.fn() },
  },
}));
vi.mock("@/lib/notify.functions", () => ({ notifyEvent: vi.fn() }));

function makeQuery(index: number) {
  const query: Record<string, unknown> = {};
  query["select"] = vi.fn((columns: string) => {
    mocks.queries[index] = { ...(mocks.queries[index] ?? {}), columns };
    return query;
  });
  query["eq"] = vi.fn(() => query);
  query["maybeSingle"] = vi.fn(() => query);
  query["upsert"] = vi.fn((payload: unknown) => {
    mocks.queries[index] = { ...(mocks.queries[index] ?? {}), payload };
    return query;
  });
  query["then"] = (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
    Promise.resolve(mocks.results[index]).then(resolve, reject);
  mocks.queries[index] = {};
  return query;
}

let data: typeof import("@/lib/data");

beforeEach(async () => {
  vi.resetModules();
  vi.resetAllMocks();
  mocks.results = [];
  mocks.queries = [];
  let index = 0;
  mocks.from.mockImplementation(() => makeQuery(index++));
  data = await import("@/lib/data");
});

describe("notification settings when the additional migration is pending", () => {
  it("falls back to legacy preferences and signals that advanced settings are unavailable", async () => {
    mocks.results = [
      { data: null, error: { code: "42703", message: "column hide_content does not exist" } },
      {
        data: { messages: false, calls: true, ringtone: false, friend_requests: true },
        error: null,
      },
    ];

    await expect(data.getNotifSettings("user-1")).resolves.toMatchObject({
      messages: false,
      ringtone: false,
      hide_content: false,
      quiet_hours_enabled: false,
      advanced_settings_available: false,
    });
    expect(mocks.from).toHaveBeenCalledTimes(2);
    expect(mocks.queries[1]?.["columns"]).toBe("messages, calls, ringtone, friend_requests");
  });

  it("saves legacy notification switches when advanced columns are not present", async () => {
    mocks.results = [
      { data: null, error: { code: "PGRST204", message: "column not found in schema cache" } },
      { data: null, error: null },
    ];

    await expect(
      data.saveNotifSettings("user-1", { ...data.DEFAULT_NOTIF, messages: false }),
    ).resolves.toBeUndefined();
    expect(mocks.from).toHaveBeenCalledTimes(2);
    expect(mocks.queries[1]?.["payload"]).toMatchObject({
      user_id: "user-1",
      messages: false,
      calls: true,
      friend_requests: true,
    });
    expect(mocks.queries[1]?.["payload"]).not.toHaveProperty("hide_content");
    expect(mocks.queries[1]?.["payload"]).not.toHaveProperty("quiet_hours_enabled");
  });
});
