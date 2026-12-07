import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { AttachmentActions } from "@/components/AttachmentActions";
import { ImageLightbox } from "@/components/ImageLightbox";
import {
  attachmentDownloadName,
  downloadAttachment,
  startStreamingDownload,
} from "@/lib/attachment-download";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const NativeURL = URL;
const fetchMock = vi.fn<typeof fetch>();
const createObjectURL = vi.fn(() => "blob:https://storage.example/original");
const revokeObjectURL = vi.fn();
const writeText = vi.fn().mockResolvedValue(undefined);
const downloads: { href: string; name: string; rel: string; attached: boolean }[] = [];
const url = "https://storage.example/private/photo.png?token=private%2Btoken&width=800#preview";

function responseFor(blob = new Blob(["original image"], { type: "image/png" })) {
  return { ok: true, blob: vi.fn().mockResolvedValue(blob) } as unknown as Response;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

function fileBytes(file: Blob) {
  return new Promise<number[]>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(Array.from(new Uint8Array(reader.result as ArrayBuffer)));
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(file);
  });
}

function renderAttachment(
  kind: "image" | "video" | "audio" | "file" = "image",
  name = "photo.png",
  mimeType = "image/png",
) {
  return render(
    <AttachmentActions url={url} name={name} kind={kind} mimeType={mimeType}>
      <span>attachment</span>
    </AttachmentActions>,
  );
}

function enableSharing(
  canShare = vi.fn().mockReturnValue(true),
  share = vi.fn().mockResolvedValue(undefined),
) {
  vi.stubGlobal("navigator", { share, canShare, clipboard: { writeText } });
  return { canShare, share };
}

beforeEach(() => {
  vi.clearAllMocks();
  downloads.length = 0;
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset().mockResolvedValue(responseFor());
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  vi.stubGlobal(
    "URL",
    class extends NativeURL {
      static override createObjectURL = createObjectURL;
      static override revokeObjectURL = revokeObjectURL;
    },
  );
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    downloads.push({
      href: this.href,
      name: this.download,
      rel: this.rel,
      attached: document.body.contains(this),
    });
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("streaming-first attachment save", () => {
  it("starts desktop save synchronously without fetching or buffering the file", async () => {
    renderAttachment();
    fireEvent.click(screen.getByRole("button", { name: "保存" }));

    expect(downloads).toHaveLength(1);
    expect(downloads[0]?.name).toBe("photo.png");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(createObjectURL).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByRole("button", { name: "保存" })).toBeEnabled());
    expect(toast.success).toHaveBeenCalledWith("写真を保存しました");
  });

  it("skips blob fetch when the platform shares links but cannot share files", async () => {
    const { share, canShare } = enableSharing(vi.fn().mockReturnValue(false));
    renderAttachment();
    fireEvent.click(screen.getByRole("button", { name: "保存" }));

    expect(canShare).toHaveBeenCalledTimes(1);
    expect(downloads).toHaveLength(1);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(share).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByRole("button", { name: "保存" })).toBeEnabled());
  });

  it("skips blob fetch when canShare is absent or its capability probe throws", async () => {
    const share = vi.fn();
    vi.stubGlobal("navigator", { share });
    const { unmount } = renderAttachment();
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "保存" })).toBeEnabled());
    unmount();

    enableSharing(
      vi.fn(() => {
        throw new Error("unsupported");
      }),
    );
    renderAttachment();
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    expect(downloads).toHaveLength(2);
    expect(fetchMock).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByRole("button", { name: "保存" })).toBeEnabled());
  });

  it.each([
    ["release bundle", "application/zip", "release bundle.zip"],
    ["RELEASE.ZIP", "application/x-zip-compressed", "RELEASE.ZIP"],
    ["installer.exe", "application/octet-stream", "installer.exe"],
  ])(
    "streams generic %s even on share-capable devices with its original name",
    async (name, mimeType, expectedName) => {
      const { share, canShare } = enableSharing();
      renderAttachment("file", name, mimeType);
      fireEvent.click(screen.getByRole("button", { name: "保存" }));

      expect(downloads[0]?.name).toBe(expectedName);
      const downloadUrl = new URL(downloads[0]!.href);
      expect(downloadUrl.searchParams.get("download")).toBe(expectedName);
      expect(downloadUrl.searchParams.get("token")).toBe("private+token");
      expect(downloadUrl.searchParams.get("width")).toBe("800");
      expect(downloadUrl.hash).toBe("#preview");
      expect(fetchMock).not.toHaveBeenCalled();
      expect(createObjectURL).not.toHaveBeenCalled();
      expect(canShare).not.toHaveBeenCalled();
      expect(share).not.toHaveBeenCalled();
      await waitFor(() => expect(screen.getByRole("button", { name: "保存" })).toBeEnabled());
    },
  );

  it.each([
    ["image", "picture.jpg", "image/jpeg"],
    ["video", "clip.mp4", "video/mp4"],
    ["audio", "recording.m4a", "audio/mp4"],
  ] as const)(
    "preserves %s file sharing, name, MIME and original bytes",
    async (kind, name, mimeType) => {
      const bytes = [0, 1, 2, 127, 255];
      fetchMock.mockResolvedValue(
        responseFor(new Blob([new Uint8Array(bytes)], { type: mimeType })),
      );
      const { share, canShare } = enableSharing();
      renderAttachment(kind, name, mimeType);
      fireEvent.click(screen.getByRole("button", { name: "保存" }));

      await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
      expect(fetchMock).toHaveBeenCalledExactlyOnceWith(url);
      expect(canShare).toHaveBeenCalledTimes(2);
      const data = share.mock.calls[0]![0] as ShareData;
      const file = data.files![0]!;
      expect(file.name).toBe(name);
      expect(file.type).toBe(mimeType);
      expect(await fileBytes(file)).toEqual(bytes);
      expect(data.title).toBe(name);
      expect(downloads).toHaveLength(0);
      expect(createObjectURL).not.toHaveBeenCalled();
    },
  );

  it("falls back to the fetched original blob when the actual media format cannot be shared", async () => {
    vi.useFakeTimers();
    const blob = new Blob(["original format"], { type: "image/avif" });
    fetchMock.mockResolvedValue(responseFor(blob));
    const { share } = enableSharing(vi.fn().mockReturnValueOnce(true).mockReturnValueOnce(false));
    renderAttachment();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "保存" })));

    expect(createObjectURL).toHaveBeenCalledWith(blob);
    expect(downloads[0]?.name).toBe("photo.png");
    expect(share).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1000);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:https://storage.example/original");
  });
});

describe("pending attachment actions", () => {
  it("coalesces save clicks across inline and menu controls while fetch and share are pending", async () => {
    const pendingFetch = deferred<Response>();
    const pendingShare = deferred<void>();
    fetchMock.mockReturnValue(pendingFetch.promise);
    const { share } = enableSharing(
      vi.fn().mockReturnValue(true),
      vi.fn().mockReturnValue(pendingShare.promise),
    );
    const { container } = renderAttachment();
    fireEvent.contextMenu(screen.getByText("attachment"));
    const saveButtons = screen.getAllByRole("button", { name: "保存" });
    act(() => {
      fireEvent.click(saveButtons[1]!);
      fireEvent.click(saveButtons[0]!);
    });
    fireEvent.click(screen.getByRole("button", { name: "ダウンロード" }));
    fireEvent.click(screen.getByRole("button", { name: "コピー" }));

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "保存" })).toBeDisabled();
    expect(container.firstChild).toHaveAttribute("aria-busy", "true");
    expect(downloads).toHaveLength(0);
    await act(async () => pendingFetch.resolve(responseFor()));
    expect(share).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    expect(share).toHaveBeenCalledTimes(1);
    expect(writeText).not.toHaveBeenCalled();
    await act(async () => pendingShare.resolve());
    expect(screen.getByRole("button", { name: "保存" })).toBeEnabled();
    expect(container.firstChild).toHaveAttribute("aria-busy", "false");
  });

  it("coalesces same-turn streaming downloads without introducing an await before the anchor click", async () => {
    renderAttachment("file", "bundle.zip", "application/zip");
    const button = screen.getByRole("button", { name: "ダウンロード" });
    act(() => {
      fireEvent.click(button);
      fireEvent.click(button);
      expect(downloads).toHaveLength(1);
    });
    expect(fetchMock).not.toHaveBeenCalled();
    await waitFor(() => expect(button).toBeEnabled());
  });

  it.each(["network", "response", "share"])(
    "restores buttons after a %s failure and permits retry",
    async (failure) => {
      const { share } = enableSharing();
      if (failure === "network") fetchMock.mockRejectedValueOnce(new Error("offline"));
      if (failure === "response") fetchMock.mockResolvedValueOnce({ ok: false } as Response);
      if (failure === "share") share.mockRejectedValueOnce(new Error("share unavailable"));
      renderAttachment();
      const button = screen.getByRole("button", { name: "保存" });
      fireEvent.click(button);
      await waitFor(() => expect(toast.error).toHaveBeenCalledWith("写真を保存できませんでした"));
      expect(button).toBeEnabled();
      expect(downloads).toHaveLength(0);
      fireEvent.click(button);
      await waitFor(() =>
        expect(toast.success).toHaveBeenCalledWith("写真を保存する画面を開きました"),
      );
      expect(button).toBeEnabled();
    },
  );

  it("keeps image clipboard support and URL fallback while coalescing copies", async () => {
    const blob = new Blob(["copy original"], { type: "image/png" });
    const pending = deferred<Response>();
    fetchMock.mockReturnValue(pending.promise);
    const write = vi.fn().mockRejectedValue(new Error("format unavailable"));
    const ClipboardItemMock = vi.fn(function (
      this: { data: Record<string, Blob> },
      data: Record<string, Blob>,
    ) {
      this.data = data;
    });
    vi.stubGlobal("ClipboardItem", ClipboardItemMock);
    vi.stubGlobal("navigator", { clipboard: { write, writeText } });
    renderAttachment();
    fireEvent.click(screen.getByRole("button", { name: "コピー" }));
    fireEvent.click(screen.getByRole("button", { name: "コピー" }));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await act(async () => pending.resolve(responseFor(blob)));
    expect(ClipboardItemMock).toHaveBeenCalledExactlyOnceWith({ "image/png": blob });
    expect(write).toHaveBeenCalledTimes(1);
    expect(writeText).toHaveBeenCalledExactlyOnceWith(url);
    expect(screen.getByRole("button", { name: "コピー" })).toBeEnabled();
  });

  it("copies a supported image directly to the clipboard without downloading it", async () => {
    const blob = new Blob(["original clipboard image"], { type: "image/png" });
    fetchMock.mockResolvedValue(responseFor(blob));
    const write = vi.fn().mockResolvedValue(undefined);
    const ClipboardItemMock = vi.fn(function () {});
    vi.stubGlobal("ClipboardItem", ClipboardItemMock);
    vi.stubGlobal("navigator", { clipboard: { write, writeText } });
    renderAttachment();
    fireEvent.click(screen.getByRole("button", { name: "コピー" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("写真をコピーしました"));
    expect(ClipboardItemMock).toHaveBeenCalledExactlyOnceWith({ "image/png": blob });
    expect(write).toHaveBeenCalledTimes(1);
    expect(writeText).not.toHaveBeenCalled();
    expect(downloads).toHaveLength(0);
    expect(screen.getByRole("button", { name: "コピー" })).toBeEnabled();
  });

  it("reports clipboard failure and restores the copy button", async () => {
    vi.stubGlobal("navigator", { clipboard: {} });
    renderAttachment();
    fireEvent.click(screen.getByRole("button", { name: "コピー" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("写真をコピーできませんでした"));
    expect(screen.getByRole("button", { name: "コピー" })).toBeEnabled();
  });
});

describe("shared download helper", () => {
  it("preserves relative signed query parameters and replaces only download", () => {
    startStreamingDownload(
      "/private/archive?token=secret&download=old",
      "日本語 archive",
      "application/zip",
    );
    expect(downloads[0]?.name).toBe("日本語 archive.zip");
    const resolved = new URL(downloads[0]!.href);
    expect(resolved.origin).toBe(new URL(document.baseURI).origin);
    expect(resolved.searchParams.get("token")).toBe("secret");
    expect(resolved.searchParams.getAll("download")).toEqual(["日本語 archive.zip"]);
    expect(downloads[0]?.rel).toBe("noreferrer");
    expect(downloads[0]?.attached).toBe(true);
    expect(document.querySelectorAll("a")).toHaveLength(0);
  });

  it.each(["blob:https://storage.example/file", "data:application/zip;base64,AAEC"])(
    "does not alter original %s URLs",
    (source) => {
      startStreamingDownload(source, "original.zip");
      expect(downloads[0]?.href).toBe(source);
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it("rejects active script URLs before clicking a link", () => {
    expect(() => startStreamingDownload("javascript:alert(1)", "unsafe")).toThrow();
    expect(downloads).toHaveLength(0);
    expect(document.querySelectorAll("a")).toHaveLength(0);
  });

  it("falls back to original ZIP bytes and revokes the temporary URL after a streaming start failure", async () => {
    vi.useFakeTimers();
    const blob = new Blob([new Uint8Array([80, 75, 3, 4])], { type: "application/zip" });
    fetchMock.mockResolvedValue(responseFor(blob));
    vi.mocked(HTMLAnchorElement.prototype.click).mockImplementationOnce(() => {
      throw new Error("blocked");
    });
    await downloadAttachment(url, "archive", "application/zip");
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(url);
    expect(createObjectURL).toHaveBeenCalledExactlyOnceWith(blob);
    expect(downloads[0]?.name).toBe("archive.zip");
    expect(document.querySelectorAll("a")).toHaveLength(0);
    expect(revokeObjectURL).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    expect(revokeObjectURL).toHaveBeenCalledExactlyOnceWith(
      "blob:https://storage.example/original",
    );
    expect(attachmentDownloadName("Archive.ZIP", "application/zip")).toBe("Archive.ZIP");
  });

  it("restores download UI when both streaming and fallback fetch fail", async () => {
    vi.mocked(HTMLAnchorElement.prototype.click).mockImplementationOnce(() => {
      throw new Error("blocked");
    });
    fetchMock.mockRejectedValueOnce(new Error("offline"));
    renderAttachment();
    fireEvent.click(screen.getByRole("button", { name: "ダウンロード" }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("写真をダウンロードできませんでした"),
    );
    expect(screen.getByRole("button", { name: "ダウンロード" })).toBeEnabled();
    expect(document.querySelectorAll("a")).toHaveLength(0);
  });
});

describe("image lightbox", () => {
  it.each(["保存", "ダウンロード"])(
    "starts desktop %s synchronously without blob fetching",
    async (action) => {
      render(<ImageLightbox url={url} name="photo.png" onClose={vi.fn()} />);
      fireEvent.click(screen.getByRole("button", { name: action }));
      expect(downloads).toHaveLength(1);
      expect(downloads[0]?.name).toBe("photo.png");
      expect(fetchMock).not.toHaveBeenCalled();
      expect(createObjectURL).not.toHaveBeenCalled();
      await waitFor(() => expect(screen.getByRole("button", { name: action })).toBeEnabled());
    },
  );

  it("keeps media sharing, locks actions through the share sheet, and restores UI on failure", async () => {
    const pending = deferred<void>();
    const { share } = enableSharing(
      vi.fn().mockReturnValue(true),
      vi.fn().mockReturnValue(pending.promise),
    );
    render(<ImageLightbox url={url} name="photo.png" onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    fireEvent.click(screen.getByRole("button", { name: "ダウンロード" }));
    await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("dialog")).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("button", { name: "印刷" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "閉じる" })).toBeEnabled();
    expect(downloads).toHaveLength(0);
    await act(async () => pending.reject(new Error("cancelled")));
    expect(toast.error).toHaveBeenCalledWith("画像の操作に失敗しました");
    expect(screen.getByRole("button", { name: "保存" })).toBeEnabled();
    expect(screen.getByRole("dialog")).toHaveAttribute("aria-busy", "false");
  });

  it("retains synchronous printing and allows closing while busy", async () => {
    const printWindow = {
      document: document.implementation.createHTMLDocument(),
      focus: vi.fn(),
      print: vi.fn(),
      close: vi.fn(),
    };
    const open = vi.spyOn(window, "open").mockReturnValue(printWindow as unknown as Window);
    const onClose = vi.fn();
    render(<ImageLightbox url={url} name="photo.png" onClose={onClose} />);
    fireEvent.click(screen.getByRole("button", { name: "印刷" }));
    expect(open).toHaveBeenCalledExactlyOnceWith("about:blank", "_blank");
    fireEvent.click(screen.getByRole("button", { name: "閉じる" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.getByRole("button", { name: "印刷" })).toBeEnabled());
  });
});
