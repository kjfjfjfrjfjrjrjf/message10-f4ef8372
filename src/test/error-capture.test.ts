import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ fetch: vi.fn() }));

vi.mock("@tanstack/react-start/server-entry", () => ({
  default: { fetch: (...args: unknown[]) => mocks.fetch(...args) },
}));

const swallowedErrorResponse = () =>
  new Response('{"unhandled":true,"message":"HTTPError"}', {
    status: 500,
    headers: { "content-type": "application/json" },
  });

afterEach(() => {
  mocks.fetch.mockReset();
  vi.resetModules();
});

describe("SSR error logging concurrency", () => {
  it("does not let a second request consume the first request's logged error", async () => {
    const previousConsoleError = console.error;
    const loggedArgs: unknown[][] = [];
    console.error = (...args: unknown[]) => loggedArgs.push(args);

    let markFirstStarted!: () => void;
    let releaseFirst!: () => void;
    const firstStarted = new Promise<void>((resolve) => {
      markFirstStarted = resolve;
    });
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });

    try {
      const { default: server } = await import("../server");
      mocks.fetch.mockImplementation(async (request: Request) => {
        if (request.url.endsWith("/first")) {
          // Simulate h3 logging the first request's original failure, then delay its response
          // while the second request reaches the wrapper first.
          console.error(new Error("first-request-private-detail"));
          markFirstStarted();
          await firstGate;
        }
        return swallowedErrorResponse();
      });

      const firstRequest = server.fetch(new Request("https://example.test/first"), {}, {});
      await firstStarted;
      const secondResponse = await server.fetch(new Request("https://example.test/second"), {}, {});
      releaseFirst();
      const firstResponse = await firstRequest;

      expect(secondResponse.status).toBe(500);
      expect(firstResponse.status).toBe(500);
      expect(secondResponse.headers.get("content-type")).toBe("text/html; charset=utf-8");
      expect(firstResponse.headers.get("content-type")).toBe("text/html; charset=utf-8");
      expect(await secondResponse.text()).not.toContain("first-request-private-detail");
      expect(await firstResponse.text()).not.toContain("first-request-private-detail");

      const firstErrorLogCount = loggedArgs.filter((args) =>
        args.some((arg) => typeof arg === "string" && arg.includes("first-request-private-detail")),
      ).length;
      expect(firstErrorLogCount).toBe(1);
      expect(loggedArgs.filter((args) => args[0] === "h3 swallowed an SSR error")).toHaveLength(2);
    } finally {
      console.error = previousConsoleError;
    }
  });
});
