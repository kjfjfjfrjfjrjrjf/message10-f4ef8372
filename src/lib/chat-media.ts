import { Upload } from "tus-js-client";
import { supabase } from "@/integrations/supabase/client";

export const FILE_MAX_BYTES = 5 * 1024 ** 3;
export const MESSAGE_WINDOW = 100;
export const UPLOAD_CHUNK_BYTES = 6 * 1024 * 1024;

/** Hosted Supabase has a storage-specific fast path; custom/local endpoints stay unchanged. */
export function storageUploadEndpoint(baseUrl: string): string {
  const url = new URL(baseUrl);
  if (url.protocol === "https:" && /^[a-z0-9-]+\.supabase\.co$/.test(url.hostname)) {
    url.hostname = url.hostname.replace(".supabase.co", ".storage.supabase.co");
  }
  return `${url.toString().replace(/\/$/, "")}/storage/v1/upload/resumable`;
}

const EXTENSION_TYPES: Record<string, string> = {
  apk: "application/vnd.android.package-archive",
  bin: "application/octet-stream",
  dmg: "application/x-apple-diskimage",
  exe: "application/vnd.microsoft.portable-executable",
  ipa: "application/octet-stream",
  msi: "application/x-msdownload",
  zip: "application/zip",
};

/** Browser File.type can be empty for programs; retain a useful server MIME type from the extension. */
export function mimeTypeForFile(file: Pick<File, "name" | "type">): string {
  if (file.type) return file.type;
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  return EXTENSION_TYPES[extension] ?? "application/octet-stream";
}

/** Any file type is allowed; the only limit is the 5GB storage ceiling. */
export function mediaError(_type: string, size: number): string | null {
  if (size < 0 || size > FILE_MAX_BYTES) return "1つのファイルは5GBまでです";
  return null;
}

/** Best effort: unknown video formats simply send without a length. */
export async function videoDuration(file: File): Promise<number | undefined> {
  if (!file.type.startsWith("video/")) return undefined;
  return new Promise((resolve) => {
    const video = document.createElement("video");
    const url = URL.createObjectURL(file);
    let finished = false;
    const finish = (d?: number) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      video.onloadedmetadata = null;
      video.onerror = null;
      video.removeAttribute("src");
      video.load();
      URL.revokeObjectURL(url);
      resolve(d !== undefined && Number.isFinite(d) ? d : undefined);
    };
    // Duration is optional; don't hold a completed transfer for eight seconds on an unknown format.
    const timer = setTimeout(() => finish(), 1500);
    video.preload = "metadata";
    video.onloadedmetadata = () => finish(video.duration);
    video.onerror = () => finish();
    video.src = url;
  });
}

const SHRINK_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
  "image/bmp",
];
export const CHAT_PHOTO_MAX_DIMENSION = 7680;
export const CHAT_PHOTO_QUALITY = 0.9;
export type ChatPhotoPreset = "data-saver" | "standard" | "high-quality";
export const CHAT_PHOTO_PRESETS: ReadonlyArray<{
  value: ChatPhotoPreset;
  label: string;
  maxDimension: number;
  quality: number;
}> = [
  { value: "data-saver", label: "容量優先（1280px）", maxDimension: 1280, quality: 0.68 },
  { value: "standard", label: "標準（1920px）", maxDimension: 1920, quality: 0.82 },
  { value: "high-quality", label: "高画質（8K・7680px）", maxDimension: 7680, quality: 0.9 },
];
const CHAT_PHOTO_PRESET_PREFIX = "soratalk-chat-photo-preset:";

export function getChatPhotoPreset(userId: string): ChatPhotoPreset {
  if (typeof window === "undefined") return "high-quality";
  try {
    const saved = window.localStorage.getItem(
      `${CHAT_PHOTO_PRESET_PREFIX}${encodeURIComponent(userId)}`,
    );
    return CHAT_PHOTO_PRESETS.some((preset) => preset.value === saved)
      ? (saved as ChatPhotoPreset)
      : "high-quality";
  } catch {
    return "high-quality";
  }
}

export function saveChatPhotoPreset(userId: string, preset: ChatPhotoPreset): void {
  if (!CHAT_PHOTO_PRESETS.some((option) => option.value === preset)) return;
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(`${CHAT_PHOTO_PRESET_PREFIX}${encodeURIComponent(userId)}`, preset);
  } catch {
    // Preserve the in-memory choice even when browser storage is unavailable.
  }
}

export function getChatPhotoOptions(userId: string): { maxDimension: number; quality: number } {
  const preset = getChatPhotoPreset(userId);
  const option = CHAT_PHOTO_PRESETS.find((item) => item.value === preset)!;
  return { maxDimension: option.maxDimension, quality: option.quality };
}

/**
 * Large photos are resized before upload so storage and downstream image loads stay light.
 * Images the browser cannot decode are sent as-is to preserve the existing upload behavior.
 */
export async function shrinkPhoto(
  file: File,
  options: { maxDimension?: number; quality?: number } = {},
): Promise<File> {
  if (!SHRINK_TYPES.includes(file.type.toLowerCase())) return file;
  try {
    const bmp = await createImageBitmap(file);
    try {
      if (bmp.width < 1 || bmp.height < 1) return file;
      const maxDimension = options.maxDimension ?? CHAT_PHOTO_PRESETS[2]!.maxDimension;
      const scale = Math.min(1, maxDimension / Math.max(bmp.width, bmp.height));
      const shouldOptimizeJpeg =
        scale === 1 &&
        file.type.toLowerCase() === "image/jpeg" &&
        file.size >= 4 * 1024 * 1024 &&
        bmp.width * bmp.height <= 40_000_000;
      if (scale === 1 && !shouldOptimizeJpeg) return file;

      const quality = options.quality ?? CHAT_PHOTO_PRESETS[2]!.quality;
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bmp.width * scale));
      canvas.height = Math.max(1, Math.round(bmp.height * scale));
      const context = canvas.getContext("2d");
      if (!context) return file;
      context.drawImage(bmp, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", quality),
      );
      if (!blob || (shouldOptimizeJpeg && blob.size >= file.size)) return file;
      return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
    } finally {
      bmp.close();
    }
  } catch {
    return file;
  }
}

/** Direct Storage + creation-with-data avoids an empty setup round trip without buffering the file. */
export async function uploadStorageFile(
  file: File,
  bucketName: "avatars" | "chat-images",
  path: string,
  onProgress: (percent: number) => void,
  signal: AbortSignal,
) {
  if (signal.aborted) throw new Error("送信を中止しました");
  const { data } = await supabase.auth.getSession();
  if (signal.aborted) throw new Error("送信を中止しました");
  if (!data.session) throw new Error("ログインが必要です");
  const token = data.session.access_token;
  let lastProgress = -1;
  await new Promise<void>((resolve, reject) => {
    const upload = new Upload(file, {
      endpoint: storageUploadEndpoint(import.meta.env["VITE_SUPABASE_URL"]),
      headers: {
        authorization: `Bearer ${token}`,
        apikey: import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"],
      },
      metadata: {
        bucketName,
        objectName: path,
        contentType: mimeTypeForFile(file),
        // Chat media can be numerous and large; avoid retaining every viewed file in the browser cache.
        // Profile images remain cacheable, while chat attachments are revalidated instead of persisted.
        cacheControl: bucketName === "chat-images" ? "no-store" : "3600",
      },
      // Supabase's supported TUS chunk size is 6 MiB; send the first chunk with creation.
      chunkSize: UPLOAD_CHUNK_BYTES,
      uploadDataDuringCreation: true,
      retryDelays: [0, 1000, 3000, 5000, 10000],
      storeFingerprintForResuming: false,
      removeFingerprintOnSuccess: true,
      onProgress: (sent, total) => {
        const percent = total > 0 ? Math.min(100, Math.round((sent / total) * 100)) : 0;
        if (percent === lastProgress) return;
        lastProgress = percent;
        onProgress(percent);
      },
      onSuccess: () => {
        signal.removeEventListener("abort", abort);
        if (lastProgress !== 100) onProgress(100);
        resolve();
      },
      onError: (error) => {
        signal.removeEventListener("abort", abort);
        reject(error);
      },
    });
    const abort = () => {
      signal.removeEventListener("abort", abort);
      void upload.abort(true).then(
        () => reject(new Error("送信を中止しました")),
        () => reject(new Error("送信を中止しました")),
      );
    };
    if (signal.aborted) {
      reject(new Error("送信を中止しました"));
      return;
    }
    signal.addEventListener("abort", abort, { once: true });
    try {
      upload.start();
    } catch (error) {
      signal.removeEventListener("abort", abort);
      reject(error);
    }
  });
}

export function uploadChatFile(
  file: File,
  path: string,
  onProgress: (percent: number) => void,
  signal: AbortSignal,
) {
  return uploadStorageFile(file, "chat-images", path, onProgress, signal);
}

export function messageWindow<T extends { id: string; created_at: string }>(
  rows: T[],
  incoming: T,
): T[] {
  const next = rows.some((row) => row.id === incoming.id)
    ? rows.map((row) => (row.id === incoming.id ? { ...row, ...incoming } : row))
    : [...rows, incoming];
  return next
    .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))
    .slice(-MESSAGE_WINDOW);
}
