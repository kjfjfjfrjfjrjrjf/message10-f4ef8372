import { afterEach, describe, expect, it, vi } from "vitest";
import { setUnreadBadge } from "@/lib/app-badge";

class DeferredImage {
  onload: (() => void) | null = null;
  src = "";
  static instances: DeferredImage[] = [];

  constructor() {
    DeferredImage.instances.push(this);
  }
}

describe("app favicon badge", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    DeferredImage.instances = [];
    document.head.querySelector("link[rel~='icon']")?.remove();
  });

  it("does not let an old image load restore a badge after unread count clears", () => {
    const icon = document.createElement("link");
    icon.rel = "icon";
    icon.href = "/favicon.png";
    document.head.append(icon);
    const baseHref = icon.href;
    const ctx = {
      drawImage: vi.fn(),
      beginPath: vi.fn(),
      arc: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      fillStyle: "",
      lineWidth: 0,
      strokeStyle: "",
    };
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
      ctx as unknown as CanvasRenderingContext2D,
    );
    vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/png,badged");
    vi.stubGlobal("Image", DeferredImage);

    setUnreadBadge(2);
    const pendingImage = DeferredImage.instances[0];
    expect(pendingImage).toBeDefined();

    setUnreadBadge(0);
    expect(icon.href).toBe(baseHref);
    pendingImage!.onload?.();

    expect(icon.href).toBe(baseHref);
    expect(ctx.drawImage).not.toHaveBeenCalled();
  });
});
