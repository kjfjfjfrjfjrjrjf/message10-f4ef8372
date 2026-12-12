import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import {
  CHAT_PHOTO_MAX_DIMENSION,
  CHAT_PHOTO_QUALITY,
  getChatPhotoOptions,
  getChatPhotoPreset,
  mediaError,
  messageWindow,
  saveChatPhotoPreset,
  shrinkPhoto,
} from "@/lib/chat-media";

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("attachment rules", () => {
  it("constrains rendered video attachments in direct and group chats", () => {
    const directChat = readFileSync("src/routes/_authenticated/chats.tsx", "utf8");
    const groupChat = readFileSync("src/components/GroupChat.tsx", "utf8");

    expect(directChat).toContain(
      "className=\"block max-h-72 max-w-full rounded-2xl object-contain sm:max-h-[240px] sm:max-w-[360px]\"",
    );
    expect(groupChat).toContain(
      "className=\"block max-h-72 max-w-full rounded-2xl object-contain sm:max-h-[240px] sm:max-w-[360px]\"",
    );
  });

  it("stores photo quality separately per account and defaults to high quality", () => {
    expect(getChatPhotoPreset("user-a")).toBe("high-quality");
    expect(getChatPhotoOptions("user-a")).toEqual({ maxDimension: 7680, quality: 0.9 });

    saveChatPhotoPreset("user-a", "data-saver");
    saveChatPhotoPreset("user-b", "standard");

    expect(getChatPhotoOptions("user-a")).toEqual({ maxDimension: 1280, quality: 0.68 });
    expect(getChatPhotoOptions("user-b")).toEqual({ maxDimension: 1920, quality: 0.82 });
  });

  it("ignores unknown photo quality presets", () => {
    saveChatPhotoPreset("user-a", "invalid" as "standard");
    expect(getChatPhotoPreset("user-a")).toBe("high-quality");
  });

  it("accepts any file type, photo format and video length up to 5GB", () => {
    expect(mediaError("image/heic", 1073741825)).toBeNull();
    expect(mediaError("video/quicktime", 4 * 1024 ** 3)).toBeNull();
    expect(mediaError("", 123)).toBeNull();
    expect(mediaError("application/x-anything", 5368709120)).toBeNull();
  });
  it("rejects any byte over the 5GB storage ceiling", () => {
    expect(mediaError("application/pdf", 5368709121)).not.toBeNull();
  });

  it("compresses oversized chat photos to the fast-transfer display target", async () => {
    const bitmap = { width: 10000, height: 7500, close: vi.fn() } as ImageBitmap;
    const drawImage = vi.fn();
    let outputQuality: number | undefined;
    vi.stubGlobal("createImageBitmap", vi.fn().mockResolvedValue(bitmap));
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      drawImage,
    } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(
      (callback, _type, quality) => {
        outputQuality = quality;
        callback(new Blob([new Uint8Array([1])], { type: "image/jpeg" }));
      },
    );

    const original = new File([new Uint8Array(1 * 1024 * 1024)], "large.png", {
      type: "image/png",
    });
    const optimized = await shrinkPhoto(original, {
      maxDimension: CHAT_PHOTO_MAX_DIMENSION,
      quality: CHAT_PHOTO_QUALITY,
    });

    expect(drawImage).toHaveBeenCalledWith(bitmap, 0, 0, 7680, 5760);
    expect(outputQuality).toBe(0.9);
    expect(optimized.name).toBe("large.jpg");
    expect(optimized.size).toBeGreaterThan(0);
    expect(bitmap.close).toHaveBeenCalledOnce();
  });

  it("keeps an image at 8K even if a small source file is larger than the resized output", async () => {
    const bitmap = { width: 10000, height: 7500, close: vi.fn() } as ImageBitmap;
    vi.stubGlobal("createImageBitmap", vi.fn().mockResolvedValue(bitmap));
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      drawImage: vi.fn(),
    } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((callback) => {
      callback(new Blob([new Uint8Array(200)], { type: "image/jpeg" }));
    });

    const original = new File([new Uint8Array(100)], "small.png", { type: "image/png" });
    const optimized = await shrinkPhoto(original);

    expect(optimized.name).toBe("small.jpg");
    expect(optimized.size).toBeGreaterThan(original.size);
    expect(bitmap.close).toHaveBeenCalledOnce();
  });

  it("does not re-encode images that are already within the selected dimension limit", async () => {
    const original = new File([new Uint8Array(100)], "small.png", { type: "image/png" });
    const createBitmap = vi.fn().mockResolvedValue({
      width: 1600,
      height: 1200,
      close: vi.fn(),
    });
    vi.stubGlobal("createImageBitmap", createBitmap);

    await expect(shrinkPhoto(original)).resolves.toBe(original);
  });

  it("re-encodes large 8K JPEGs only when the result is smaller", async () => {
    const bitmap = { width: 7680, height: 4320, close: vi.fn() } as ImageBitmap;
    vi.stubGlobal("createImageBitmap", vi.fn().mockResolvedValue(bitmap));
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      drawImage: vi.fn(),
    } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((callback) => {
      callback(new Blob([new Uint8Array(1000)], { type: "image/jpeg" }));
    });

    const original = new File([new Uint8Array(5 * 1024 * 1024)], "large.jpg", {
      type: "image/jpeg",
    });
    const optimized = await shrinkPhoto(original);

    expect(optimized.name).toBe("large.jpg");
    expect(optimized.size).toBe(1000);
    expect(bitmap.close).toHaveBeenCalledOnce();
  });

  it("keeps a large JPEG when the optimized result would increase its size", async () => {
    const bitmap = { width: 7680, height: 4320, close: vi.fn() } as ImageBitmap;
    vi.stubGlobal("createImageBitmap", vi.fn().mockResolvedValue(bitmap));
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      drawImage: vi.fn(),
    } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((callback) => {
      callback(new Blob([new Uint8Array(6 * 1024 * 1024)], { type: "image/jpeg" }));
    });
    const original = new File([new Uint8Array(5 * 1024 * 1024)], "large.jpg", {
      type: "image/jpeg",
    });

    await expect(shrinkPhoto(original)).resolves.toBe(original);
  });

  it("preserves the source image if an 8K canvas cannot be created", async () => {
    const bitmap = { width: 10000, height: 7500, close: vi.fn() } as ImageBitmap;
    vi.stubGlobal("createImageBitmap", vi.fn().mockResolvedValue(bitmap));
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    const original = new File([new Uint8Array(100)], "large.png", { type: "image/png" });

    await expect(shrinkPhoto(original)).resolves.toBe(original);
    expect(bitmap.close).toHaveBeenCalledOnce();
  });
});
