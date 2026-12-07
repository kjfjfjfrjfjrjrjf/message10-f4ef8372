import { Upload } from "tus-js-client";
import { supabase } from "@/integrations/supabase/client";

export const FILE_MAX_BYTES = 5 * 1024 ** 3;
export const MESSAGE_WINDOW = 100;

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
    const finish = (d?: number) => {
      clearTimeout(timer);
      video.removeAttribute("src");
      video.load();
      URL.revokeObjectURL(url);
      resolve(d !== undefined && Number.isFinite(d) ? d : undefined);
    };
    const timer = setTimeout(() => finish(), 8000);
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
/** Large photos are resized to at most 2560px so chats stay light; anything the browser cannot read is sent as is. */
export async function shrinkPhoto(file: File): Promise<File> {
  if (!SHRINK_TYPES.includes(file.type.toLowerCase()) || file.size < 1.5 * 1024 * 1024) return file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 2560 / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext("2d")?.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    bmp.close();
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch {
    return file;
  }
}

/** TUS streams 6MB chunks; the whole video is never read into JavaScript memory. */
export async function uploadChatFile(
  file: File,
  path: string,
  onProgress: (percent: number) => void,
  signal: AbortSignal,
) {
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new Error("ログインが必要です");
  const token = data.session.access_token;
  await new Promise<void>((resolve, reject) => {
    const upload = new Upload(file, {
      endpoint: `${import.meta.env["VITE_SUPABASE_URL"]}/storage/v1/upload/resumable`,
      headers: {
        authorization: `Bearer ${token}`,
        apikey: import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"],
      },
      metadata: {
        bucketName: "chat-images",
        objectName: path,
        contentType: file.type || "application/octet-stream",
        cacheControl: "3600",
      },
      chunkSize: 6 * 1024 * 1024,
      retryDelays: [0, 1000, 3000, 5000, 10000],
      storeFingerprintForResuming: false,
      removeFingerprintOnSuccess: true,
      onProgress: (sent, total) => onProgress(Math.round((sent / total) * 100)),
      onSuccess: () => {
        signal.removeEventListener("abort", abort);
        resolve();
      },
      onError: (error) => {
        signal.removeEventListener("abort", abort);
        reject(error);
      },
    });
    const abort = () => {
      void upload.abort(true).finally(() => reject(new Error("送信を中止しました")));
    };
    if (signal.aborted) {
      reject(new Error("送信を中止しました"));
      return;
    }
    signal.addEventListener("abort", abort, { once: true });
    upload.start();
  });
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
