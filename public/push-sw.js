// Messaging service worker: shows push notifications only. It does not cache pages.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

function askForegroundClient(client, data) {
  if (typeof MessageChannel === "undefined") return Promise.resolve(false);
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    let settled = false;
    const finish = (handled) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      channel.port1.close();
      resolve(handled);
    };
    const timeout = setTimeout(() => finish(false), 1200);
    channel.port1.onmessage = (event) => finish(event.data?.handled === true);
    try {
      client.postMessage({ type: "soratalk:push", payload: data }, [channel.port2]);
    } catch (e) {
      finish(false);
    }
  });
}

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    data = { title: "そらトーク", body: event.data ? event.data.text() : "" };
  }
  const title = data.title || "そらトーク";
  const isCall = typeof data.tag === "string" && data.tag.startsWith("call-");
  event.waitUntil(
    (async () => {
      // red circle with the unread count on the home-screen app icon, like LINE
      if (!isCall && self.navigator && self.navigator.setAppBadge) {
        try {
          if (data.badge > 0) await self.navigator.setAppBadge(data.badge);
          else await self.navigator.setAppBadge();
        } catch (e) {
          /* ignore */
        }
      }
      if (!isCall) {
        const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
        const visible = wins.filter((c) => c.focused && c.visibilityState === "visible");
        if (data.id && (data.kind === "message" || data.kind === "group_message")) {
          for (const client of visible) {
            if (await askForegroundClient(client, data)) return;
          }
        } else if (visible.length) return;
      } else {
        const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
        const visible = wins.filter((c) => c.focused && c.visibilityState === "visible");
        for (const client of visible) {
          if (await askForegroundClient(client, data)) return;
        }
      }
      await self.registration.showNotification(title, {
        body: data.body || "",
        icon: "/icon-512.png",
        badge: "/icon-512.png",
        tag: data.tag || undefined,
        renotify: !isCall && !!data.tag,
        silent: !!data.silent,
        requireInteraction: typeof data.tag === "string" && data.tag.startsWith("call-"),
        vibrate: isCall ? [300] : [80, 60, 80],
        data: { url: data.url || "/chats" },
      });
    })(),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const path = (event.notification.data && event.notification.data.url) || "/chats";
  const target = new URL(path, self.location.origin).href;
  event.waitUntil(
    (async () => {
      const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const c of all) {
        if (new URL(c.url).origin === self.location.origin) {
          await c.focus();
          if ("navigate" in c) {
            try {
              await c.navigate(target);
            } catch (e) {
              /* ignore */
            }
          }
          return;
        }
      }
      await self.clients.openWindow(target);
    })(),
  );
});
