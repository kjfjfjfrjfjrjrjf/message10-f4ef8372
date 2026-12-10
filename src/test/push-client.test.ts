import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  from: vi.fn(),
  getPushServerConfiguration: vi.fn(),
  getPushDeliveryHealth: vi.fn(),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc: mocks.rpc, from: mocks.from },
}));

/** The saved-subscription lookup chain used by the client. */
function savedSubscription(result: { data: unknown; error: unknown }) {
  const q = {
    select: vi.fn(() => q),
    eq: vi.fn(() => q),
    maybeSingle: vi.fn(() => Promise.resolve(result)),
  };
  return q;
}
vi.mock("@/lib/notify.functions", () => ({
  getPushServerConfiguration: mocks.getPushServerConfiguration,
  getPushDeliveryHealth: mocks.getPushDeliveryHealth,
}));

const endpoint = "https://push.test/subscription";
let subscription: PushSubscription;
let pushManager: {
  getSubscription: ReturnType<typeof vi.fn>;
  subscribe: ReturnType<typeof vi.fn>;
};
let registration: { pushManager: typeof pushManager };
let notification: {
  permission: NotificationPermission;
  requestPermission: ReturnType<typeof vi.fn>;
};
let pushClient: typeof import("@/lib/push-client");

describe("browser push subscription persistence", () => {
  beforeEach(async () => {
    vi.resetModules();
    vi.clearAllMocks();

    subscription = {
      endpoint,
      toJSON: () => ({ endpoint, keys: { p256dh: "public-key", auth: "auth-secret" } }),
      unsubscribe: vi.fn(),
    } as unknown as PushSubscription;
    pushManager = {
      getSubscription: vi.fn().mockResolvedValue(subscription),
      subscribe: vi.fn().mockResolvedValue(subscription),
    };
    registration = { pushManager };
    const serviceWorker = {
      getRegistration: vi.fn().mockResolvedValue(registration),
      register: vi.fn().mockResolvedValue(registration),
      ready: Promise.resolve(registration),
    };
    notification = {
      permission: "granted",
      requestPermission: vi.fn().mockResolvedValue("granted"),
    };
    mocks.getPushServerConfiguration.mockResolvedValue({ configured: true });
    mocks.getPushDeliveryHealth.mockResolvedValue({ failures: 0, paused: false });

    vi.stubGlobal("navigator", { userAgent: "Mozilla/5.0", serviceWorker });
    vi.stubGlobal("Notification", notification);
    vi.stubGlobal("PushManager", class PushManager {});
    mocks.rpc.mockResolvedValue({ data: null, error: null });
    mocks.from.mockImplementation(() => savedSubscription({ data: { id: "sub-1" }, error: null }));
    pushClient = await import("@/lib/push-client");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("reports on only after an existing browser subscription is saved on the server", async () => {
    await expect(pushClient.getPushState()).resolves.toBe("on");
    expect(mocks.rpc).toHaveBeenCalledWith("save_push_subscription", {
      _endpoint: endpoint,
      _p256dh: "public-key",
      _auth: "auth-secret",
    });
  });

  it("does not claim push is on when subscription synchronization fails", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "database unavailable" } });
    const logError = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(pushClient.getPushState()).resolves.toBe("sync-error");
    expect(logError).toHaveBeenCalledOnce();
  });

  it("asks for a new subscription when the server paused this device", async () => {
    mocks.getPushDeliveryHealth.mockResolvedValue({ failures: 5, paused: true });

    await expect(pushClient.getPushState()).resolves.toBe("needs-resubscribe");
  });

  it("reports an unconfigured server instead of claiming closed-site push is ready", async () => {
    mocks.getPushServerConfiguration.mockResolvedValue({ configured: false });

    await expect(pushClient.getPushState()).resolves.toBe("server-unconfigured");
  });

  it("rejects enabling when the server does not save the subscription", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "database unavailable" } });

    await expect(pushClient.enablePush()).rejects.toThrow("database unavailable");
    expect(pushManager.subscribe).not.toHaveBeenCalled();
  });

  it("creates and persists a browser subscription when enabling for the first time", async () => {
    pushManager.getSubscription.mockResolvedValueOnce(null);

    await expect(pushClient.enablePush()).resolves.toBe("on");
    expect(notification.requestPermission).toHaveBeenCalledOnce();
    expect(pushManager.subscribe).toHaveBeenCalledWith(
      expect.objectContaining({ userVisibleOnly: true }),
    );
    expect(mocks.rpc).toHaveBeenCalledOnce();
  });

  it("replaces a subscription the server no longer has", async () => {
    mocks.from.mockImplementationOnce(() => savedSubscription({ data: null, error: null }));
    const renewedEndpoint = "https://push.test/renewed";
    const renewed = {
      endpoint: renewedEndpoint,
      toJSON: () => ({ endpoint: renewedEndpoint, keys: { p256dh: "p", auth: "a" } }),
      unsubscribe: vi.fn(),
    } as unknown as PushSubscription;
    pushManager.subscribe.mockResolvedValueOnce(renewed);

    await expect(pushClient.getPushState()).resolves.toBe("on");
    expect(subscription.unsubscribe).toHaveBeenCalledOnce();
    expect(pushManager.subscribe).toHaveBeenCalledOnce();
    expect(mocks.rpc).toHaveBeenCalledWith("save_push_subscription", {
      _endpoint: renewedEndpoint,
      _p256dh: "p",
      _auth: "a",
    });
  });

  it("keeps the subscription when the saved state cannot be read", async () => {
    mocks.from.mockImplementationOnce(() =>
      savedSubscription({ data: null, error: { message: "offline" } }),
    );

    await expect(pushClient.getPushState()).resolves.toBe("on");
    expect(pushManager.subscribe).not.toHaveBeenCalled();
  });

  it("does not try to synchronize when browser permission is not granted", async () => {
    notification.permission = "default";

    await expect(pushClient.getPushState()).resolves.toBe("off");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
