import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const realtime = vi.hoisted(() => ({ channel: vi.fn(), removeChannel: vi.fn(), rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: realtime }));

import {
  markReadAndTouchLastSeen,
  READ_PULSE_MS,
  startReadPulse,
  type ReadPulse,
} from "@/lib/read-receipts";
import { createQueryRefresh } from "@/lib/query-refresh";
import { QueryClient } from "@tanstack/react-query";

let status: (status: string) => void;
let receive: (message: { payload: Record<string, unknown> }) => void;
let send: ReturnType<typeof vi.fn>;
let visibility: DocumentVisibilityState;
let pulses: ReadPulse[];
const flush = () => vi.advanceTimersByTimeAsync(0);
const changeVisibility = (state: DocumentVisibilityState) => {
  visibility = state;
  document.dispatchEvent(new Event("visibilitychange"));
};
function start(markRead = vi.fn(async () => {}), onPeerPulse?: () => void) {
  const pulse = startReadPulse({
    channelName: "read-test",
    event: "read-pulse",
    markRead,
    ...(onPeerPulse ? { onPeerPulse } : {}),
  });
  pulses.push(pulse);
  return { pulse, markRead };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-07T00:00:00Z"));
  visibility = "visible";
  pulses = [];
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
  vi.stubGlobal("crypto", { randomUUID: () => "reader-session" });
  send = vi.fn(async () => "ok");
  const channel = {
    on: vi.fn((_type, _filter, callback) => {
      receive = callback;
      return channel;
    }),
    subscribe: vi.fn((callback) => {
      status = callback;
      return channel;
    }),
    send,
  };
  realtime.channel.mockReturnValue(channel);
  realtime.removeChannel.mockResolvedValue("ok");
});

afterEach(() => {
  pulses.forEach((pulse) => pulse.stop());
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("event-driven durable read receipts", () => {
  it.each([
    ["friend", "mark_read", { friend: "friend-id" }],
    ["group", "mark_group_read", { g: "group-id" }],
  ] as const)("touches last activity after a successful %s read", async (kind, readRpc, args) => {
    realtime.rpc.mockResolvedValue({ error: null });

    await markReadAndTouchLastSeen(kind, kind === "friend" ? "friend-id" : "group-id");

    expect(realtime.rpc.mock.calls).toEqual([[readRpc, args], ["touch_last_seen"]]);
  });

  it("does not touch activity when marking read fails", async () => {
    const readError = new Error("read failed");
    realtime.rpc.mockResolvedValue({ error: readError });

    await expect(markReadAndTouchLastSeen("friend", "friend-id")).rejects.toBe(readError);

    expect(realtime.rpc).toHaveBeenCalledTimes(1);
  });

  it("retries the activity update when touch_last_seen fails", async () => {
    const activityError = new Error("activity update failed");
    realtime.rpc
      .mockResolvedValueOnce({ error: null })
      .mockResolvedValueOnce({ error: activityError });

    await expect(markReadAndTouchLastSeen("group", "group-id")).rejects.toBe(activityError);

    expect(realtime.rpc).toHaveBeenNthCalledWith(1, "mark_group_read", { g: "group-id" });
    expect(realtime.rpc).toHaveBeenNthCalledWith(2, "touch_last_seen");
  });

  it("performs only the initial DB sync during 60 idle seconds, with at most one heartbeat/second", async () => {
    const { markRead } = start();
    status("SUBSCRIBED");
    await flush();
    expect(markRead).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledTimes(1);
    const durableTimestamp = send.mock.calls[0]![0].payload.at;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(markRead).toHaveBeenCalledTimes(1);
    expect(READ_PULSE_MS).toBe(1000);
    expect(send).toHaveBeenCalledTimes(61);
    expect(send.mock.calls.every(([message]) => message.payload.at === durableTimestamp)).toBe(
      true,
    );
  });

  it("never broadcasts before SUBSCRIBED or after subscription loss", async () => {
    const { pulse, markRead } = start();
    await vi.advanceTimersByTimeAsync(5000);
    expect(markRead).toHaveBeenCalledTimes(1);
    expect(send).not.toHaveBeenCalled();
    status("SUBSCRIBED");
    expect(send).toHaveBeenCalledTimes(1);
    status("CHANNEL_ERROR");
    pulse.notifyDataChange(["new-message"]);
    await vi.advanceTimersByTimeAsync(5000);
    expect(markRead).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenCalledTimes(1);
    status("SUBSCRIBED");
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("coalesces 100 incoming events to one trailing DB write at the one-second limit", async () => {
    const { pulse, markRead } = start();
    status("SUBSCRIBED");
    await flush();
    for (let i = 0; i < 100; i++) pulse.notifyDataChange([`message-${i}`]);
    await vi.advanceTimersByTimeAsync(999);
    expect(markRead).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(markRead).toHaveBeenCalledTimes(2);
    expect(send.mock.calls.length).toBeLessThanOrEqual(4);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(markRead).toHaveBeenCalledTimes(2);
  });

  it("deduplicates repeated history rows and overlapping insert events", async () => {
    const { pulse, markRead } = start();
    await flush();
    pulse.notifyDataChange(["a", "b"]);
    pulse.notifyDataChange(["a"]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(markRead).toHaveBeenCalledTimes(2);
    for (let i = 0; i < 20; i++) pulse.notifyDataChange(["a", "b"]);
    pulse.notifyDataChange([]);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(markRead).toHaveBeenCalledTimes(2);
    pulse.notifyDataChange(["c"]);
    await flush();
    expect(markRead).toHaveBeenCalledTimes(3);
  });

  it("does not lose messages arriving during a pending read, and never overlaps DB requests", async () => {
    let finish!: () => void;
    const markRead = vi
      .fn<() => Promise<void>>()
      .mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            finish = resolve;
          }),
      )
      .mockResolvedValue(undefined);
    const { pulse } = start(markRead);
    await flush();
    pulse.notifyDataChange(["during-write"]);
    await vi.advanceTimersByTimeAsync(5000);
    expect(markRead).toHaveBeenCalledTimes(1);
    finish();
    await flush();
    expect(markRead).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(markRead).toHaveBeenCalledTimes(2);
  });

  it("retries failures without needing a new message, then stays idle after success", async () => {
    const markRead = vi
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(new Error("offline"))
      .mockRejectedValueOnce(new Error("still offline"))
      .mockResolvedValue(undefined);
    start(markRead);
    await flush();
    expect(markRead).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(999);
    expect(markRead).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(markRead).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1999);
    expect(markRead).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(markRead).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(markRead).toHaveBeenCalledTimes(3);
  });

  it("also retries synchronous errors and caps retry intervals at 30 seconds", async () => {
    const markRead = vi.fn(() => {
      throw new Error("offline");
    });
    const { pulse } = start(markRead);
    await vi.advanceTimersByTimeAsync(61_000);
    // Attempts at 0, 1, 3, 7, 15, 31, 61 seconds (not 61 idle writes).
    expect(markRead).toHaveBeenCalledTimes(7);
    pulse.notifyDataChange(["during-backoff"]);
    await vi.advanceTimersByTimeAsync(29_999);
    expect(markRead).toHaveBeenCalledTimes(7);
    await vi.advanceTimersByTimeAsync(1);
    expect(markRead).toHaveBeenCalledTimes(8);
  });

  it("keeps hidden tabs silent, then reconciles on visibility restore exactly once", async () => {
    visibility = "hidden";
    const { pulse, markRead } = start();
    status("SUBSCRIBED");
    pulse.notifyDataChange(["hidden-message"]);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(markRead).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
    changeVisibility("visible");
    await flush();
    expect(markRead).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledTimes(1);
    changeVisibility("visible");
    await vi.advanceTimersByTimeAsync(10_000);
    expect(markRead).toHaveBeenCalledTimes(1);
    changeVisibility("hidden");
    const broadcasts = send.mock.calls.length;
    pulse.notifyDataChange(["another-hidden-message"]);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(markRead).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledTimes(broadcasts);
    changeVisibility("visible");
    await flush();
    expect(markRead).toHaveBeenCalledTimes(2);
  });

  it("suspends failure retries while hidden and resumes them on restore", async () => {
    const markRead = vi
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValue(undefined);
    start(markRead);
    await flush();
    changeVisibility("hidden");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(markRead).toHaveBeenCalledTimes(1);
    changeVisibility("visible");
    await flush();
    expect(markRead).toHaveBeenCalledTimes(2);
  });

  it("coalesces peer bursts in 100ms and ignores duplicate or older durable timestamps", async () => {
    const client = new QueryClient();
    const invalidate = vi.spyOn(client, "invalidateQueries");
    const refresh = createQueryRefresh(client);
    const onPeerPulse = vi.fn(() => refresh.invalidate(["group-reads", "group"]));
    start(undefined, onPeerPulse);
    for (let i = 1; i <= 100; i++) receive({ payload: { from: "peer", at: i } });
    for (let i = 0; i < 10; i++) receive({ payload: { from: "peer", at: 100 } });
    receive({ payload: { from: "peer", at: 99 } });
    receive({ payload: { from: "peer", at: 0 } });
    receive({ payload: { from: "peer", at: "invalid" } });
    expect(onPeerPulse).toHaveBeenCalledTimes(100);
    await vi.advanceTimersByTimeAsync(99);
    expect(invalidate).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(invalidate).toHaveBeenCalledTimes(1);
    receive({ payload: { from: "other-peer", at: 50 } });
    await vi.advanceTimersByTimeAsync(100);
    expect(invalidate).toHaveBeenCalledTimes(2);
    changeVisibility("hidden");
    receive({ payload: { from: "peer", at: 101 } });
    await vi.advanceTimersByTimeAsync(100);
    expect(invalidate).toHaveBeenCalledTimes(2);
    refresh.dispose();
    client.clear();
  });

  it("removes its visibility listener and all timers; cleanup is idempotent", async () => {
    const add = vi.spyOn(document, "addEventListener");
    const remove = vi.spyOn(document, "removeEventListener");
    const { pulse, markRead } = start();
    status("SUBSCRIBED");
    await flush();
    pulse.notifyDataChange(["pending"]);
    const listener = add.mock.calls.find(([event]) => event === "visibilitychange")![1];
    pulse.stop();
    pulse.stop();
    expect(remove).toHaveBeenCalledWith("visibilitychange", listener);
    expect(realtime.removeChannel).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
    const broadcasts = send.mock.calls.length;
    changeVisibility("hidden");
    changeVisibility("visible");
    status("SUBSCRIBED");
    pulse.notifyDataChange(["after-stop"]);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(markRead).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledTimes(broadcasts);
  });

  it("does not send a queued microtask write after immediate cleanup", async () => {
    const { pulse, markRead } = start();
    pulse.stop();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(markRead).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("does not retry a failed in-flight write or broadcast after cleanup", async () => {
    let fail!: (error: Error) => void;
    const markRead = vi.fn(
      () =>
        new Promise<void>((_resolve, reject) => {
          fail = reject;
        }),
    );
    const { pulse } = start(markRead);
    status("SUBSCRIBED");
    await flush();
    pulse.notifyDataChange(["while-pending"]);
    pulse.stop();
    fail(new Error("offline"));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(markRead).toHaveBeenCalledTimes(1);
    expect(send).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});
