import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { runInNewContext } from "node:vm";
import { MessageChannel } from "node:worker_threads";
import { describe, expect, it, vi } from "vitest";

const source = readFileSync(resolve(process.cwd(), "public/push-sw.js"), "utf8");

function createWorker(client: {
  focused: boolean;
  visibilityState: string;
  postMessage: ReturnType<typeof vi.fn>;
}) {
  const handlers = new Map<string, (event: never) => void>();
  const showNotification = vi.fn().mockResolvedValue(undefined);
  const self = {
    addEventListener: (type: string, handler: (event: never) => void) =>
      handlers.set(type, handler),
    skipWaiting: vi.fn(),
    clients: {
      claim: vi.fn().mockResolvedValue(undefined),
      matchAll: vi.fn().mockResolvedValue([client]),
    },
    navigator: { setAppBadge: vi.fn().mockResolvedValue(undefined) },
    registration: { showNotification },
    location: { origin: "https://soratalk.test" },
  };
  runInNewContext(source, { self, MessageChannel, URL, setTimeout, clearTimeout });
  return { handlers, showNotification };
}

async function dispatchMessagePush(handlers: Map<string, (event: never) => void>) {
  let pending: Promise<void> | undefined;
  handlers.get("push")?.({
    data: {
      json: () => ({
        id: "message-id",
        kind: "message",
        title: "フレンド",
        body: "こんにちは",
        url: "/chats?with=sender",
        tag: "chat-sender",
      }),
    },
    waitUntil: (promise: Promise<void>) => {
      pending = promise;
    },
  } as never);
  await pending;
}

async function dispatchCallPush(handlers: Map<string, (event: never) => void>) {
  let pending: Promise<void> | undefined;
  handlers.get("push")?.({
    data: {
      json: () => ({
        title: "フレンドさんからビデオ通話",
        body: "タップして参加",
        url: "/call/call-id",
        tag: "call-call-id",
      }),
    },
    waitUntil: (promise: Promise<void>) => {
      pending = promise;
    },
  } as never);
  await pending;
}

describe("push service worker foreground handoff", () => {
  it("suppresses a system notification only when a visible app confirms handling", async () => {
    const client = {
      focused: true,
      visibilityState: "visible",
      postMessage: vi.fn((_message, ports: MessagePort[]) =>
        ports[0]?.postMessage({ handled: true }),
      ),
    };
    const worker = createWorker(client);

    await dispatchMessagePush(worker.handlers);

    expect(client.postMessage).toHaveBeenCalledOnce();
    expect(worker.showNotification).not.toHaveBeenCalled();
  });

  it("shows a system notification when a focused page cannot handle the push", async () => {
    const client = {
      focused: true,
      visibilityState: "visible",
      postMessage: vi.fn(),
    };
    const worker = createWorker(client);

    await dispatchMessagePush(worker.handlers);

    expect(worker.showNotification).toHaveBeenCalledOnce();
  });

  it("hands call pushes to the visible app and does not show a duplicate system notification", async () => {
    const client = {
      focused: true,
      visibilityState: "visible",
      postMessage: vi.fn((_message, ports: MessagePort[]) =>
        ports[0]?.postMessage({ handled: true }),
      ),
    };
    const worker = createWorker(client);

    await dispatchCallPush(worker.handlers);

    expect(client.postMessage).toHaveBeenCalledOnce();
    expect(worker.showNotification).not.toHaveBeenCalled();
  });

  it("vibrates a background call notification only once", async () => {
    const client = {
      focused: false,
      visibilityState: "hidden",
      postMessage: vi.fn(),
    };
    const worker = createWorker(client);

    await dispatchCallPush(worker.handlers);

    expect(worker.showNotification).toHaveBeenCalledWith(
      "フレンドさんからビデオ通話",
      expect.objectContaining({
        renotify: false,
        vibrate: [300],
      }),
    );
  });
});
