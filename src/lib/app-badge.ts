/** LINE-style red dot on the app icon (home-screen icon via Badging API, plus the browser tab icon). */
let baseIcon: string | null = null;
let badgeUpdate = 0;

export function setUnreadBadge(count: number) {
  if (typeof window === "undefined") return;
  const currentUpdate = ++badgeUpdate;
  const nav = navigator as Navigator & {
    setAppBadge?: (n?: number) => Promise<void>;
    clearAppBadge?: () => Promise<void>;
  };
  try {
    if (count > 0) nav.setAppBadge?.(count).catch(() => {});
    else nav.clearAppBadge?.().catch(() => {});
  } catch {
    /* unsupported */
  }

  document.title = document.title.replace(/^\(\d+\+?\)\s*/, "");
  if (count > 0) document.title = `(${count > 99 ? "99+" : count}) ${document.title}`;

  const link = document.querySelector<HTMLLinkElement>("link[rel~='icon']");
  if (!link) return;
  if (baseIcon === null) baseIcon = link.href;
  if (count <= 0) {
    link.href = baseIcon;
    return;
  }
  const img = new Image();
  img.onload = () => {
    if (currentUpdate !== badgeUpdate) return;
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(img, 0, 0, 64, 64);
    ctx.beginPath();
    ctx.arc(48, 16, 14, 0, Math.PI * 2);
    ctx.fillStyle = "#ef4444";
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#ffffff";
    ctx.stroke();
    link.href = c.toDataURL("image/png");
  };
  img.src = baseIcon;
}
