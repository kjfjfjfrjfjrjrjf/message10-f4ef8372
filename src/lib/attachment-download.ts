export function attachmentDownloadName(name: string, mimeType?: string) {
  const fallback = name || "soratalk-media";
  if (
    (mimeType === "application/zip" || mimeType === "application/x-zip-compressed") &&
    !/\.zip$/i.test(fallback)
  ) {
    return `${fallback}.zip`;
  }
  return fallback;
}

export async function fetchAttachmentBlob(url: string) {
  const response = await fetch(url);
  if (!response.ok) throw new Error("メディアを取得できませんでした");
  return response.blob();
}

function clickDownload(url: string, name: string) {
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.rel = "noreferrer";
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    link.remove();
  }
}

export function downloadAttachmentBlob(blob: Blob, name: string) {
  const objectUrl = URL.createObjectURL(blob);
  try {
    clickDownload(objectUrl, name);
  } finally {
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  }
}

export function startStreamingDownload(url: string, name: string, mimeType?: string) {
  const fileName = attachmentDownloadName(name, mimeType);
  const downloadUrl = new URL(url, document.baseURI);
  if (downloadUrl.protocol === "http:" || downloadUrl.protocol === "https:") {
    // Preserve signed URL parameters; storage supplies the attachment disposition.
    downloadUrl.searchParams.set("download", fileName);
  } else if (downloadUrl.protocol !== "blob:" && downloadUrl.protocol !== "data:") {
    throw new Error("ダウンロードURLが無効です");
  }
  clickDownload(downloadUrl.toString(), fileName);
}

export async function downloadAttachment(url: string, name: string, mimeType?: string) {
  try {
    // Keep this before any await so browser downloads retain the button's user gesture.
    startStreamingDownload(url, name, mimeType);
  } catch {
    const blob = await fetchAttachmentBlob(url);
    downloadAttachmentBlob(blob, attachmentDownloadName(name, mimeType));
  }
}

function supportsFileSharing(name: string, mimeType: string) {
  if (
    typeof navigator === "undefined" ||
    typeof navigator.share !== "function" ||
    typeof navigator.canShare !== "function" ||
    typeof File === "undefined"
  ) {
    return false;
  }
  try {
    // Capability probe only: do not download private media just to discover no file sharing.
    return navigator.canShare({ files: [new File([], name, { type: mimeType })] });
  } catch {
    return false;
  }
}

export async function saveAttachment(
  url: string,
  name: string,
  title: string,
  mimeType: string,
  shareMedia: boolean,
) {
  const fileName = attachmentDownloadName(name, mimeType);
  if (!shareMedia || !supportsFileSharing(fileName, mimeType)) {
    await downloadAttachment(url, fileName, mimeType);
    return "downloaded" as const;
  }

  // Only share-capable media needs an in-memory File. Never transcode its original bytes.
  const blob = await fetchAttachmentBlob(url);
  const file = new File([blob], fileName, { type: blob.type || mimeType });
  if (navigator.canShare({ files: [file] })) {
    await navigator.share({ files: [file], title });
    return "shared" as const;
  }
  // The actual format can still be unsupported even when the capability probe succeeded.
  downloadAttachmentBlob(blob, fileName);
  return "downloaded" as const;
}
