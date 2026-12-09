import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { createQueryRefresh, UNREAD_REFRESH_MIN_INTERVAL_MS } from "@/lib/query-refresh";

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("bounded realtime query refresh bursts", () => {
  it("refreshes each key once for a 100-event burst, without weakening staleTime", async () => {
    const client = new QueryClient();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    const refresh = createQueryRefresh(client);
    for (let i = 0; i < 100; i++) {
      refresh.invalidate(["unread"]);
      refresh.invalidate(["group-unread"]);
    }
    await vi.advanceTimersByTimeAsync(99);
    expect(invalidate).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(invalidate).toHaveBeenCalledTimes(2);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["unread"] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["group-unread"] });
    refresh.invalidate(["unread"]);
    await vi.advanceTimersByTimeAsync(UNREAD_REFRESH_MIN_INTERVAL_MS - 1);
    expect(invalidate).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(invalidate).toHaveBeenCalledTimes(3);
    expect(client.getDefaultOptions().queries?.staleTime).toBeUndefined();
    refresh.dispose();
    client.clear();
  });

  it("continuous events cannot postpone the first refresh beyond 100ms", async () => {
    const client = new QueryClient();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    const refresh = createQueryRefresh(client);
    refresh.invalidate(["unread"]);
    for (let i = 0; i < 9; i++) {
      await vi.advanceTimersByTimeAsync(10);
      refresh.invalidate(["unread"]);
    }
    expect(invalidate).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(10);
    expect(invalidate).toHaveBeenCalledTimes(1);
    refresh.dispose();
    client.clear();
  });

  it("bounds sustained unread recounts while retaining one trailing refresh", async () => {
    const client = new QueryClient();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    const refresh = createQueryRefresh(client);
    refresh.invalidate(["group-unread"]);
    await vi.advanceTimersByTimeAsync(100);
    for (let i = 0; i < 60; i++) {
      refresh.invalidate(["group-unread"]);
      await vi.advanceTimersByTimeAsync(100);
    }
    expect(invalidate).toHaveBeenCalledTimes(7);
    refresh.invalidate(["group-unread"]);
    await vi.advanceTimersByTimeAsync(UNREAD_REFRESH_MIN_INTERVAL_MS);
    expect(invalidate).toHaveBeenCalledTimes(8);
    refresh.dispose();
    client.clear();
  });

  it("shares pending refreshes across AppShell and conversations on the same client", async () => {
    const client = new QueryClient();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    const shell = createQueryRefresh(client);
    const chat = createQueryRefresh(client);
    shell.invalidate(["group-unread"]);
    chat.invalidate(["group-unread"]);
    shell.dispose();
    await vi.advanceTimersByTimeAsync(100);
    expect(invalidate).toHaveBeenCalledTimes(1);
    chat.dispose();
    client.clear();
  });

  it("cancels pending work when every owner stops and ignores subsequent invalidations", async () => {
    const client = new QueryClient();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    const first = createQueryRefresh(client);
    const second = createQueryRefresh(client);
    first.invalidate(["unread"]);
    second.invalidate(["unread"]);
    first.dispose();
    second.dispose();
    first.invalidate(["group-unread"]);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(invalidate).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
    client.clear();
  });

  it("keeps client caches and different conversation keys independent", async () => {
    const a = new QueryClient();
    const b = new QueryClient();
    const invalidateA = vi.spyOn(a, "invalidateQueries");
    const invalidateB = vi.spyOn(b, "invalidateQueries");
    const first = createQueryRefresh(a);
    const second = createQueryRefresh(b);
    first.invalidate(["group-reads", "a"]);
    first.invalidate(["group-reads", "b"]);
    second.invalidate(["group-reads", "a"]);
    await vi.advanceTimersByTimeAsync(100);
    expect(invalidateA).toHaveBeenCalledTimes(2);
    expect(invalidateB).toHaveBeenCalledTimes(1);
    first.dispose();
    second.dispose();
    a.clear();
    b.clear();
  });
});
