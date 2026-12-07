import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  uploads: [] as Array<{
    file: File;
    options: Record<string, unknown>;
    start: ReturnType<typeof vi.fn>;
    abort: ReturnType<typeof vi.fn>;
  }>,
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { getSession: mocks.getSession } },
}));
vi.mock("tus-js-client", () => ({
  Upload: class {
    start = vi.fn();
    abort = vi.fn().mockResolvedValue(undefined);
    constructor(file: File, options: Record<string, unknown>) {
      mocks.uploads.push({ file, options, start: this.start, abort: this.abort });
    }
  },
}));

import { storageUploadEndpoint, uploadChatFile, UPLOAD_CHUNK_BYTES } from "@/lib/chat-media";

beforeEach(() => {
  vi.stubEnv("VITE_SUPABASE_URL", "https://exampleproject.supabase.co");
  vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "public-test-key");
  mocks.getSession.mockResolvedValue({ data: { session: { access_token: "test-token" } } });
  mocks.uploads.length = 0;
});
afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});

const callback = (options: Record<string, unknown>, key: string) =>
  options[key] as (...args: number[]) => void;

describe("Fast resumable uploads", () => {
  it("uses the hosted direct Storage path but preserves local and custom endpoints", () => {
    expect(storageUploadEndpoint("https://exampleproject.supabase.co")).toBe(
      "https://exampleproject.storage.supabase.co/storage/v1/upload/resumable",
    );
    expect(storageUploadEndpoint("http://127.0.0.1:54321")).toBe(
      "http://127.0.0.1:54321/storage/v1/upload/resumable",
    );
    expect(storageUploadEndpoint("https://storage.example.com")).toBe(
      "https://storage.example.com/storage/v1/upload/resumable",
    );
    expect(storageUploadEndpoint("https://exampleproject.storage.supabase.co")).toBe(
      "https://exampleproject.storage.supabase.co/storage/v1/upload/resumable",
    );
  });

  it("sends the original program bytes with the first supported-size chunk and avoids duplicate progress renders", async () => {
    const file = new File(["original-program-bytes"], "program.exe");
    const progress = vi.fn();
    const pending = uploadChatFile(
      file,
      "user/friend/file",
      progress,
      new AbortController().signal,
    );
    await Promise.resolve();
    const upload = mocks.uploads[0]!;
    expect(upload.file).toBe(file);
    expect(upload.options["uploadDataDuringCreation"]).toBe(true);
    expect(upload.options["chunkSize"]).toBe(UPLOAD_CHUNK_BYTES);
    expect(upload.options["endpoint"]).toBe(
      "https://exampleproject.storage.supabase.co/storage/v1/upload/resumable",
    );
    expect(upload.options["metadata"]).toMatchObject({
      contentType: "application/vnd.microsoft.portable-executable",
      cacheControl: "no-store",
    });
    callback(upload.options, "onProgress")(1, 1000);
    callback(upload.options, "onProgress")(2, 1000);
    callback(upload.options, "onProgress")(10, 1000);
    callback(upload.options, "onSuccess")();
    await pending;
    expect(progress.mock.calls.map(([percent]) => percent)).toEqual([0, 1, 100]);
  });

  it("does not authenticate or start an already cancelled upload", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      uploadChatFile(new File(["x"], "x.zip"), "p", vi.fn(), controller.signal),
    ).rejects.toThrow("送信を中止しました");
    expect(mocks.getSession).not.toHaveBeenCalled();
    expect(mocks.uploads).toHaveLength(0);
  });

  it("aborts the transfer and rejects even when termination fails", async () => {
    const controller = new AbortController();
    const pending = uploadChatFile(new File(["x"], "x.zip"), "p", vi.fn(), controller.signal);
    await Promise.resolve();
    mocks.uploads[0]!.abort.mockRejectedValueOnce(new Error("offline"));
    const rejection = expect(pending).rejects.toThrow("送信を中止しました");
    controller.abort();
    await rejection;
    expect(mocks.uploads[0]!.abort).toHaveBeenCalledWith(true);
  });
});
