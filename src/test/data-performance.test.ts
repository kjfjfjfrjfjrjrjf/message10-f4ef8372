import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  storageFrom: vi.fn(),
  createSignedUrl: vi.fn(),
  getSession: vi.fn(),
  getUser: vi.fn(),
  onAuthStateChange: vi.fn(),
  rpc: vi.fn(),
  notifyEvent: vi.fn(),
  authListener: undefined as
    ((event: string, session: { user: { id: string } } | null) => void) | undefined,
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: mocks.from,
    storage: { from: mocks.storageFrom },
    auth: {
      getSession: mocks.getSession,
      getUser: mocks.getUser,
      onAuthStateChange: mocks.onAuthStateChange,
    },
    rpc: mocks.rpc,
  },
}));
vi.mock("@/lib/notify.functions", () => ({ notifyEvent: mocks.notifyEvent }));

type Query = {
  select: ReturnType<typeof vi.fn>;
  eq: ReturnType<typeof vi.fn>;
  or: ReturnType<typeof vi.fn>;
  in: ReturnType<typeof vi.fn>;
  neq: ReturnType<typeof vi.fn>;
  gt: ReturnType<typeof vi.fn>;
  order: ReturnType<typeof vi.fn>;
  is: ReturnType<typeof vi.fn>;
  limit: ReturnType<typeof vi.fn>;
  insert: ReturnType<typeof vi.fn>;
  single: ReturnType<typeof vi.fn>;
  maybeSingle: ReturnType<typeof vi.fn>;
  then: ReturnType<typeof vi.fn>;
};

function query(result: unknown = { data: [], error: null }): Query {
  const q: Query = {
    select: vi.fn(() => q),
    eq: vi.fn(() => q),
    or: vi.fn(() => q),
    in: vi.fn(() => q),
    neq: vi.fn(() => q),
    gt: vi.fn(() => q),
    order: vi.fn(() => q),
    is: vi.fn(() => q),
    limit: vi.fn(() => q),
    insert: vi.fn(() => q),
    single: vi.fn(() => q),
    maybeSingle: vi.fn(() => q),
    then: vi.fn((resolve, reject) => Promise.resolve(result).then(resolve, reject)),
  };
  return q;
}

function deferred<T>() {
  let resolve!: (result: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function flush() {
  for (let i = 0; i < 12; i++) await Promise.resolve();
}

function authenticate(id: string | null, event = id ? "SIGNED_IN" : "SIGNED_OUT") {
  mocks.authListener?.(event, id ? { user: { id } } : null);
}

let data: typeof import("@/lib/data");

beforeEach(async () => {
  vi.resetModules();
  vi.resetAllMocks();
  mocks.authListener = undefined;
  mocks.getSession.mockResolvedValue({ data: { session: { user: { id: "me" } } }, error: null });
  mocks.onAuthStateChange.mockImplementation((listener) => {
    mocks.authListener = listener;
    return { data: { subscription: { unsubscribe: vi.fn() } } };
  });
  mocks.storageFrom.mockReturnValue({ createSignedUrl: mocks.createSignedUrl });
  mocks.createSignedUrl.mockImplementation(async (path: string) => ({
    data: { signedUrl: `signed:${path}:${mocks.createSignedUrl.mock.calls.length}` },
    error: null,
  }));
  mocks.notifyEvent.mockResolvedValue(undefined);
  data = await import("@/lib/data");
});

afterEach(() => {
  vi.useRealTimers();
});

describe("friend/profile query performance", () => {
  it("starts accepted requests and own blocks concurrently, then fetches unique unblocked IDs", async () => {
    const relations = deferred<unknown>();
    const blocks = deferred<unknown>();
    const relationQuery = query(relations.promise);
    const blockQuery = query(blocks.promise);
    const profile = { id: "friend", display_name: "友達", friend_code: "123", avatar_path: null };
    const profileQuery = query({ data: [profile] });
    mocks.from.mockImplementation((table: string) => {
      if (table === "friend_requests") return relationQuery;
      if (table === "blocks") return blockQuery;
      if (table === "profiles") return profileQuery;
      throw new Error(`Unexpected table: ${table}`);
    });

    const result = data.getFriends("me");
    await flush();
    expect(relationQuery.then).toHaveBeenCalledTimes(1);
    expect(blockQuery.then).toHaveBeenCalledTimes(1);
    expect(relationQuery.eq).toHaveBeenCalledWith("status", "accepted");
    expect(relationQuery.or).toHaveBeenCalledWith("sender_id.eq.me,receiver_id.eq.me");
    expect(blockQuery.eq).toHaveBeenCalledWith("blocker_id", "me");
    expect(mocks.from).not.toHaveBeenCalledWith("profiles");

    relations.resolve({
      data: [
        { sender_id: "me", receiver_id: "friend" },
        { sender_id: "friend", receiver_id: "me" },
        { sender_id: "me", receiver_id: "blocked" },
      ],
    });
    await flush();
    expect(mocks.from).not.toHaveBeenCalledWith("profiles");
    blocks.resolve({ data: [{ blocked_id: "blocked" }] });
    expect(await result).toEqual([profile]);
    expect(profileQuery.in).toHaveBeenCalledWith("id", ["friend"]);
    expect(mocks.getUser).not.toHaveBeenCalled();
    expect(mocks.getSession).not.toHaveBeenCalled();
  });

  it("does not query profiles when all accepted friends are blocked or absent", async () => {
    mocks.from.mockImplementation((table: string) =>
      query({
        data:
          table === "friend_requests"
            ? [{ sender_id: "me", receiver_id: "blocked" }]
            : [{ blocked_id: "blocked" }],
      }),
    );
    expect(await data.getFriends("me")).toEqual([]);
    expect(mocks.from).not.toHaveBeenCalledWith("profiles");
  });

  it("propagates accepted-request, block-list, and profile lookup errors", async () => {
    const failure = new Error("friends unavailable");
    mocks.from.mockImplementation((table: string) =>
      query(
        table === "friend_requests" ? { data: null, error: failure } : { data: [], error: null },
      ),
    );
    await expect(data.getFriends("me")).rejects.toBe(failure);

    const blockFailure = new Error("blocks unavailable");
    mocks.from.mockImplementation((table: string) =>
      query(
        table === "friend_requests"
          ? { data: [{ sender_id: "me", receiver_id: "friend" }], error: null }
          : table === "blocks"
            ? { data: null, error: blockFailure }
            : { data: [], error: null },
      ),
    );
    await expect(data.getFriends("me")).rejects.toBe(blockFailure);

    const profileFailure = new Error("profiles unavailable");
    mocks.from.mockImplementation((table: string) =>
      query(
        table === "friend_requests"
          ? { data: [{ sender_id: "me", receiver_id: "friend" }], error: null }
          : table === "blocks"
            ? { data: [], error: null }
            : { data: null, error: profileFailure },
      ),
    );
    await expect(data.getFriends("me")).rejects.toBe(profileFailure);
  });

  it("deduplicates profile IDs without mutating callers and skips empty lists", async () => {
    const profiles = query({ data: [{ id: "a" }, { id: "b" }] });
    mocks.from.mockReturnValue(profiles);
    const ids = ["a", "b", "a", "b"];
    expect(await data.getProfiles(ids)).toEqual([{ id: "a" }, { id: "b" }]);
    expect(profiles.in).toHaveBeenCalledWith("id", ["a", "b"]);
    expect(ids).toEqual(["a", "b", "a", "b"]);
    mocks.from.mockClear();
    expect(await data.getProfiles([])).toEqual([]);
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("propagates standalone profile lookup errors", async () => {
    const failure = new Error("profiles unavailable");
    mocks.from.mockReturnValue(query({ data: null, error: failure }));
    await expect(data.getProfiles(["friend"])).rejects.toBe(failure);
  });
});

describe("account-isolated signed URL LRU", () => {
  it("uses the full 8K transform for chat photo previews", () => {
    expect(data.CHAT_IMAGE_8K).toEqual({
      width: 7680,
      height: 7680,
      resize: "contain",
      quality: 80,
    });
  });

  it("coalesces concurrent identical requests and preserves the original URL and signing TTL", async () => {
    const signing = deferred<{ data: { signedUrl: string } }>();
    mocks.createSignedUrl.mockReturnValue(signing.promise);
    const first = data.signedUrl("chat-images", "me/photo.png", data.CHAT_IMAGE_8K);
    const second = data.signedUrl("chat-images", "me/photo.png", { ...data.CHAT_IMAGE_8K });
    await flush();
    expect(mocks.createSignedUrl).toHaveBeenCalledTimes(1);
    expect(mocks.createSignedUrl).toHaveBeenCalledWith("me/photo.png", 3600, {
      transform: data.CHAT_IMAGE_8K,
    });
    signing.resolve({
      data: { signedUrl: "https://storage.test/original-signature?token=unchanged" },
    });
    expect(await Promise.all([first, second])).toEqual([
      "https://storage.test/original-signature?token=unchanged",
      "https://storage.test/original-signature?token=unchanged",
    ]);
    expect(await data.signedUrl("chat-images", "me/photo.png", data.CHAT_IMAGE_8K)).toBe(
      "https://storage.test/original-signature?token=unchanged",
    );
    expect(mocks.createSignedUrl).toHaveBeenCalledTimes(1);
    expect(mocks.getSession).toHaveBeenCalledTimes(1);
    expect(mocks.onAuthStateChange).toHaveBeenCalledTimes(1);
    expect(mocks.getUser).not.toHaveBeenCalled();
  });

  it("keys every transform option, original variant, bucket, and path without property-order collisions", async () => {
    await data.signedUrl("chat-images", "photo");
    const base = { width: 7680, height: 7680, resize: "contain" as const, quality: 80 };
    await data.signedUrl("chat-images", "photo", base);
    await data.signedUrl("chat-images", "photo", {
      quality: 80,
      resize: "contain",
      height: 7680,
      width: 7680,
    });
    expect(mocks.createSignedUrl).toHaveBeenCalledTimes(2);
    await data.signedUrl("chat-images", "photo", { ...base, width: 1024 });
    await data.signedUrl("chat-images", "photo", { ...base, height: 1024 });
    await data.signedUrl("chat-images", "photo", { ...base, quality: 60 });
    await data.signedUrl("chat-images", "photo", { ...base, resize: "cover" });
    await data.signedUrl("chat-images", "photo", { ...base, format: "origin" });
    await data.signedUrl("avatars", "photo", base);
    await data.signedUrl("chat-images", "other-photo", base);
    expect(mocks.createSignedUrl).toHaveBeenCalledTimes(9);
    expect(mocks.createSignedUrl.mock.calls[0]).toEqual(["photo", 3600, undefined]);
  });

  it("snapshots transforms before asynchronous work so caller mutation cannot poison cache keys", async () => {
    const transform = { ...data.CHAT_IMAGE_8K };
    const request = data.signedUrl("chat-images", "photo", transform);
    transform.width = 512;
    await request;
    expect(mocks.createSignedUrl).toHaveBeenCalledWith("photo", 3600, {
      transform: data.CHAT_IMAGE_8K,
    });
    await data.signedUrl("chat-images", "photo", data.CHAT_IMAGE_8K);
    expect(mocks.createSignedUrl).toHaveBeenCalledTimes(1);
    await data.signedUrl("chat-images", "photo", transform);
    expect(mocks.createSignedUrl).toHaveBeenCalledTimes(2);
  });

  it("expires at 50 minutes, and cache hits do not extend the lifetime", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    const first = await data.signedUrl("avatars", "avatar");
    vi.setSystemTime(new Date("2026-01-01T00:49:59.999Z"));
    expect(await data.signedUrl("avatars", "avatar")).toBe(first);
    expect(mocks.createSignedUrl).toHaveBeenCalledTimes(1);
    vi.setSystemTime(new Date("2026-01-01T00:50:00Z"));
    expect(await data.signedUrl("avatars", "avatar")).not.toBe(first);
    expect(mocks.createSignedUrl).toHaveBeenCalledTimes(2);
  });

  it("caps the cache at 100 and evicts the least recently used entry only on insertion", async () => {
    for (let i = 0; i < 100; i++) await data.signedUrl("avatars", `avatar-${i}`);
    const first = await data.signedUrl("avatars", "avatar-0");
    await data.signedUrl("avatars", "avatar-50");
    // A full-cache hit must not evict another cached entry.
    await data.signedUrl("avatars", "avatar-1");
    expect(mocks.createSignedUrl).toHaveBeenCalledTimes(100);
    await data.signedUrl("avatars", "avatar-100");
    expect(await data.signedUrl("avatars", "avatar-0")).toBe(first);
    expect(mocks.createSignedUrl).toHaveBeenCalledTimes(101);
    await data.signedUrl("avatars", "avatar-2");
    expect(mocks.createSignedUrl).toHaveBeenCalledTimes(102);
    await data.signedUrl("avatars", "avatar-3");
    expect(mocks.createSignedUrl).toHaveBeenCalledTimes(103);
  });

  it("clears failed in-flight requests so both rejection and missing URL can recover", async () => {
    const failure = deferred<unknown>();
    mocks.createSignedUrl.mockReturnValueOnce(failure.promise);
    const first = data.signedUrl("avatars", "avatar");
    const second = data.signedUrl("avatars", "avatar");
    const outcomes = Promise.allSettled([first, second]);
    await flush();
    const error = new Error("storage unavailable");
    failure.reject(error);
    expect(await outcomes).toEqual([
      { status: "rejected", reason: error },
      { status: "rejected", reason: error },
    ]);
    expect(mocks.createSignedUrl).toHaveBeenCalledTimes(1);
    mocks.createSignedUrl.mockResolvedValueOnce({ data: null, error: new Error("denied") });
    expect(await data.signedUrl("avatars", "avatar")).toBeNull();
    expect(await data.signedUrl("avatars", "avatar")).toBe("signed:avatar:3");
    expect(mocks.createSignedUrl).toHaveBeenCalledTimes(3);
  });

  it("isolates identity changes, ignores same-user token refresh, and clears on sign-out", async () => {
    const first = await data.signedUrl("chat-images", "private-photo");
    authenticate("me", "TOKEN_REFRESHED");
    expect(await data.signedUrl("chat-images", "private-photo")).toBe(first);
    expect(mocks.createSignedUrl).toHaveBeenCalledTimes(1);
    authenticate("other-user");
    const other = await data.signedUrl("chat-images", "private-photo");
    expect(other).not.toBe(first);
    authenticate(null);
    expect(await data.signedUrl("chat-images", "private-photo")).toBeNull();
    expect(mocks.createSignedUrl).toHaveBeenCalledTimes(2);
    authenticate("me");
    expect(await data.signedUrl("chat-images", "private-photo")).not.toBe(first);
    expect(mocks.createSignedUrl).toHaveBeenCalledTimes(3);
  });

  it("never returns or re-caches an old account's in-flight URL", async () => {
    const oldSigning = deferred<{ data: { signedUrl: string } }>();
    mocks.createSignedUrl.mockReturnValueOnce(oldSigning.promise);
    const oldRequest = data.signedUrl("chat-images", "private-photo");
    await flush();
    authenticate("other-user");
    const current = await data.signedUrl("chat-images", "private-photo");
    oldSigning.resolve({ data: { signedUrl: "private-old-account-url" } });
    expect(await oldRequest).toBeNull();
    expect(await data.signedUrl("chat-images", "private-photo")).toBe(current);
    expect(mocks.createSignedUrl).toHaveBeenCalledTimes(2);
  });

  it("old completion cannot remove a newer request after signing out and back into the same account", async () => {
    const oldSigning = deferred<{ data: { signedUrl: string } }>();
    const newSigning = deferred<{ data: { signedUrl: string } }>();
    mocks.createSignedUrl
      .mockReturnValueOnce(oldSigning.promise)
      .mockReturnValueOnce(newSigning.promise);
    const oldRequest = data.signedUrl("avatars", "avatar");
    await flush();
    authenticate(null);
    authenticate("me");
    const newRequest = data.signedUrl("avatars", "avatar");
    await flush();
    oldSigning.resolve({ data: { signedUrl: "old-url" } });
    expect(await oldRequest).toBeNull();
    const joinedRequest = data.signedUrl("avatars", "avatar");
    await flush();
    expect(mocks.createSignedUrl).toHaveBeenCalledTimes(2);
    newSigning.resolve({ data: { signedUrl: "new-url" } });
    expect(await Promise.all([newRequest, joinedRequest])).toEqual(["new-url", "new-url"]);
  });

  it("auth changes during initialization take priority over a stale session snapshot", async () => {
    const session = deferred<unknown>();
    mocks.getSession.mockReturnValueOnce(session.promise);
    const request = data.signedUrl("avatars", "avatar");
    authenticate(null);
    session.resolve({ data: { session: { user: { id: "me" } } }, error: null });
    expect(await request).toBeNull();
    expect(mocks.createSignedUrl).not.toHaveBeenCalled();
    authenticate("other-user");
    expect(await data.signedUrl("avatars", "avatar")).toBe("signed:avatar:1");
  });

  it("recovers after session initialization rejects", async () => {
    mocks.getSession.mockRejectedValueOnce(new Error("session unavailable"));
    await expect(data.signedUrl("avatars", "avatar")).rejects.toThrow("session unavailable");
    expect(await data.signedUrl("avatars", "avatar")).toBe("signed:avatar:1");
    expect(mocks.getSession).toHaveBeenCalledTimes(2);
    expect(mocks.onAuthStateChange).toHaveBeenCalledTimes(1);
  });
});

describe("group unread query reuse and exact counts", () => {
  it("uses supplied groups without a membership request and retains exact count filters", async () => {
    const groups = [
      { id: "group-a", last_read_at: "2026-01-01T00:00:00Z" },
      { id: "group-b", last_read_at: "2026-02-01T00:00:00Z" },
      { id: "group-c", last_read_at: "2026-03-01T00:00:00Z" },
    ];
    const queries = [query({ count: 12345 }), query({ count: 0 }), query({ count: 2 })];
    for (const q of queries) mocks.from.mockReturnValueOnce(q);
    expect(await data.getGroupUnread("me", groups)).toEqual({ "group-a": 12345, "group-c": 2 });
    expect(mocks.from).not.toHaveBeenCalledWith("group_members");
    queries.forEach((q, index) => {
      expect(q.select).toHaveBeenCalledWith("id", { count: "exact", head: true });
      expect(q.eq).toHaveBeenCalledWith("group_id", groups[index]!.id);
      expect(q.neq).toHaveBeenCalledWith("sender_id", "me");
      expect(q.gt).toHaveBeenCalledWith("created_at", groups[index]!.last_read_at);
      expect(q.is).toHaveBeenCalledWith("deleted_at", null);
      expect(q.limit).not.toHaveBeenCalled();
    });
  });

  it("treats an explicitly empty known group list as complete", async () => {
    expect(await data.getGroupUnread("me", [])).toEqual({});
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("falls back to the current user's groups for existing callers", async () => {
    const membership = query({
      data: [
        {
          group_id: "group-a",
          muted: true,
          last_read_at: "2026-01-01T00:00:00Z",
          chat_groups: { id: "group-a", name: "A", created_by: "me", group_code: "123" },
        },
      ],
      error: null,
    });
    const messages = query({ count: 2500 });
    mocks.from.mockImplementation((table: string) =>
      table === "group_members" ? membership : messages,
    );
    expect(await data.getGroupUnread("me")).toEqual({ "group-a": 2500 });
    expect(membership.eq).toHaveBeenCalledWith("user_id", "me");
    expect(messages.gt).toHaveBeenCalledWith("created_at", "2026-01-01T00:00:00Z");
  });

  it("rejects a failed group unread count instead of returning a partial map", async () => {
    const failure = new Error("group counts unavailable");
    mocks.from.mockReturnValue(query({ count: null, error: failure }));
    await expect(
      data.getGroupUnread("me", [{ id: "group-a", last_read_at: "read-time" }]),
    ).rejects.toBe(failure);
  });

  it("limits requests to six concurrent counts but still counts every group exactly", async () => {
    const groups = Array.from({ length: 15 }, (_, index) => ({
      id: `group-${index}`,
      last_read_at: "read-time",
    }));
    const counts = groups.map(() => deferred<{ count: number }>());
    const queries = counts.map((count) => query(count.promise));
    for (const q of queries) mocks.from.mockReturnValueOnce(q);
    const result = data.getGroupUnread("me", groups);
    await flush();
    expect(mocks.from).toHaveBeenCalledTimes(6);
    counts[0]!.resolve({ count: 10001 });
    await flush();
    expect(mocks.from).toHaveBeenCalledTimes(7);
    for (let i = 1; i < counts.length; i++) {
      counts[i]!.resolve({ count: i + 1 });
      await flush();
    }
    const expected = Object.fromEntries(
      groups.map((g, index) => [g.id, index === 0 ? 10001 : index + 1]),
    );
    expect(await result).toEqual(expected);
    expect(mocks.from).toHaveBeenCalledTimes(groups.length);
    for (const q of queries) expect(q.then).toHaveBeenCalledTimes(1);
  });
});

describe("direct unread pagination", () => {
  it("counts every unread message across stable keyset pages", async () => {
    const firstPage = Array.from({ length: 1000 }, (_, index) => ({
      id: `message-${String(index).padStart(4, "0")}`,
      sender_id: "alice",
    }));
    const secondPage = Array.from({ length: 7 }, (_, index) => ({
      id: `message-${String(index + 1000).padStart(4, "0")}`,
      sender_id: "bob",
    }));
    const pages = [
      query({ data: firstPage, error: null }),
      query({ data: secondPage, error: null }),
    ];
    mocks.from.mockReturnValueOnce(pages[0]).mockReturnValueOnce(pages[1]);

    expect(await data.getUnread("me")).toEqual({ alice: 1000, bob: 7 });
    expect(mocks.from).toHaveBeenCalledTimes(2);
    pages.forEach((page) => {
      expect(page.select).toHaveBeenCalledWith("id, sender_id");
      expect(page.eq).toHaveBeenCalledWith("receiver_id", "me");
      expect(page.is).toHaveBeenNthCalledWith(1, "read_at", null);
      expect(page.is).toHaveBeenNthCalledWith(2, "deleted_at", null);
      expect(page.order).toHaveBeenCalledWith("id", { ascending: true });
      expect(page.limit).toHaveBeenCalledWith(1000);
    });
    expect(pages[0]!.gt).not.toHaveBeenCalled();
    expect(pages[1]!.gt).toHaveBeenCalledWith("id", "message-0999");
  });

  it("propagates a page query error instead of returning a partial count", async () => {
    const failure = new Error("messages unavailable");
    mocks.from.mockReturnValue(query({ data: null, error: failure }));
    await expect(data.getUnread("me")).rejects.toBe(failure);
  });
});

describe("local IDs do not replace server authorization", () => {
  it("gets profile, mutes, and call host ID from the local session without a getUser network request", async () => {
    const profile = { id: "me", display_name: "Me", friend_code: "123", avatar_path: null };
    const profileQuery = query({ data: profile, error: null });
    const muteQuery = query({ data: [{ friend_id: "friend" }] });
    const callQuery = query({ data: { id: "call-id" }, error: null });
    mocks.from.mockImplementation((table: string) => {
      if (table === "profiles") return profileQuery;
      if (table === "friend_mutes") return muteQuery;
      if (table === "calls") return callQuery;
      throw new Error(`Unexpected table: ${table}`);
    });
    expect(await data.getMe()).toEqual(profile);
    expect(await data.getMutes()).toEqual(["friend"]);
    expect(await data.startCall("audio", [])).toBe("call-id");
    expect(profileQuery.eq).toHaveBeenCalledWith("id", "me");
    expect(muteQuery.eq).toHaveBeenCalledWith("user_id", "me");
    expect(callQuery.insert).toHaveBeenCalledWith({ host_id: "me", kind: "audio" });
    expect(mocks.getUser).not.toHaveBeenCalled();
  });

  it("does not query data when signed out and propagates database authorization errors", async () => {
    mocks.getSession.mockResolvedValue({ data: { session: null }, error: null });
    await expect(data.getMe()).rejects.toThrow("ログインしてください");
    expect(await data.getMutes()).toEqual([]);
    await expect(data.startCall("video", [])).rejects.toThrow("ログインしてください");
    expect(mocks.from).not.toHaveBeenCalled();
    mocks.getSession.mockResolvedValue({ data: { session: { user: { id: "me" } } }, error: null });
    const denied = new Error("RLS denied");
    mocks.from.mockReturnValue(query({ data: null, error: denied }));
    await expect(data.getMe()).rejects.toBe(denied);
    await expect(data.startCall("video", [])).rejects.toBe(denied);
  });

  it("propagates notification settings and mute lookup errors", async () => {
    const settingsFailure = new Error("notification settings unavailable");
    mocks.from.mockReturnValue(query({ data: null, error: settingsFailure }));
    await expect(data.getNotifSettings("me")).rejects.toBe(settingsFailure);

    const muteFailure = new Error("mutes unavailable");
    mocks.from.mockReturnValue(query({ data: null, error: muteFailure }));
    await expect(data.getMutes()).rejects.toBe(muteFailure);
  });

  it("sets a requested passcode before inserting call invitations", async () => {
    const callQuery = query({ data: { id: "call-id" }, error: null });
    const inviteQuery = query({ data: null, error: null });
    const passcode = deferred<{ error: null }>();
    const order: string[] = [];
    inviteQuery.insert.mockImplementation(() => {
      order.push("invite");
      return inviteQuery;
    });
    mocks.from.mockImplementation((table: string) => {
      if (table === "calls") return callQuery;
      if (table === "call_invites") return inviteQuery;
      throw new Error(`Unexpected table: ${table}`);
    });
    mocks.rpc.mockImplementation(() => {
      order.push("passcode");
      return passcode.promise;
    });

    const started = data.startCall("video", ["friend"], "1234");
    await flush();
    expect(mocks.rpc).toHaveBeenCalledWith("set_call_passcode", { c: "call-id", pw: "1234" });
    expect(mocks.from).not.toHaveBeenCalledWith("call_invites");
    passcode.resolve({ error: null });
    expect(await started).toBe("call-id");
    expect(order).toEqual(["passcode", "invite"]);
    expect(inviteQuery.insert).toHaveBeenCalledWith([{ call_id: "call-id", user_id: "friend" }]);
  });
});
