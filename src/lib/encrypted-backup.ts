const MAGIC = new TextEncoder().encode("SORATALK-BACKUP-1\n");
const SALT_BYTES = 16;
const IV_BYTES = 12;
const LENGTH_BYTES = 8;
const RECORD_LENGTH_BYTES = 4;
const CHUNK_BYTES = 1024 * 1024;
const PBKDF2_ITERATIONS = 310_000;
const MAX_BACKUP_BYTES = 5 * 1024 ** 3;
const HEADER_BYTES = MAGIC.length + SALT_BYTES + LENGTH_BYTES;

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

function requireCrypto(): Crypto {
  if (!globalThis.crypto?.subtle) throw new Error("このブラウザーでは暗号化を利用できません");
  return globalThis.crypto;
}

async function deriveKey(password: string, salt: Uint8Array): Promise<CryptoKey> {
  const crypto = requireCrypto();
  const material = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt: toArrayBuffer(salt),
      iterations: PBKDF2_ITERATIONS,
    },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

function associatedData(
  index: number,
  length: number,
  salt: Uint8Array,
  totalLength: number,
): Uint8Array {
  const data = new Uint8Array(8 + salt.length + LENGTH_BYTES);
  data.set(salt, 8);
  data.set(writeTotalLength(totalLength), 8 + salt.length);
  const view = new DataView(data.buffer);
  view.setUint32(0, index);
  view.setUint32(4, length);
  return data;
}

function writeLength(value: number): Uint8Array {
  const bytes = new Uint8Array(RECORD_LENGTH_BYTES);
  new DataView(bytes.buffer).setUint32(0, value);
  return bytes;
}

function readLength(bytes: Uint8Array): number {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0);
}

function writeTotalLength(value: number): Uint8Array {
  const bytes = new Uint8Array(LENGTH_BYTES);
  new DataView(bytes.buffer).setBigUint64(0, BigInt(value));
  return bytes;
}

function readTotalLength(bytes: Uint8Array): number {
  const value = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getBigUint64(0);
  if (value > BigInt(MAX_BACKUP_BYTES)) throw new Error("バックアップが大きすぎます");
  return Number(value);
}

function hasMagic(bytes: Uint8Array): boolean {
  return MAGIC.every((byte, index) => bytes[index] === byte);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Encrypt a Blob in independently authenticated chunks to avoid buffering its contents. */
export async function encryptBackup(source: Blob, password: string): Promise<Blob> {
  if (password.length < 12) throw new Error("パスワードは12文字以上にしてください");
  if (source.size < 1 || source.size > MAX_BACKUP_BYTES)
    throw new Error("バックアップのサイズが上限を超えています");

  const crypto = requireCrypto();
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const key = await deriveKey(password, salt);
  const parts: BlobPart[] = [
    toArrayBuffer(MAGIC),
    toArrayBuffer(salt),
    toArrayBuffer(writeTotalLength(source.size)),
  ];
  let index = 0;
  for (let offset = 0; offset < source.size; offset += CHUNK_BYTES) {
    const plain = new Uint8Array(
      await source.slice(offset, Math.min(source.size, offset + CHUNK_BYTES)).arrayBuffer(),
    );
    const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
    const encrypted = await crypto.subtle.encrypt(
      {
        name: "AES-GCM",
        iv: toArrayBuffer(iv),
        additionalData: toArrayBuffer(associatedData(index, plain.length, salt, source.size)),
      },
      key,
      toArrayBuffer(plain),
    );
    parts.push(toArrayBuffer(writeLength(plain.length)), toArrayBuffer(iv), encrypted);
    index++;
  }
  return new Blob(parts, { type: "application/octet-stream" });
}

/** Decrypt and authenticate every chunk before returning any plaintext to the caller. */
export async function decryptBackup(file: Blob, password: string): Promise<Blob> {
  if (password.length < 12) throw new Error("パスワードは12文字以上にしてください");
  if (file.size < HEADER_BYTES + RECORD_LENGTH_BYTES + IV_BYTES + 16)
    throw new Error("バックアップファイルの形式が正しくありません");

  const header = new Uint8Array(await file.slice(0, HEADER_BYTES).arrayBuffer());
  if (!hasMagic(header)) throw new Error("バックアップファイルの形式が正しくありません");
  const salt = header.slice(MAGIC.length, MAGIC.length + SALT_BYTES);
  const totalLength = readTotalLength(header.slice(MAGIC.length + SALT_BYTES));
  if (totalLength < 1) throw new Error("バックアップファイルが空です");

  const crypto = requireCrypto();
  const key = await deriveKey(password, salt);
  const parts: BlobPart[] = [];
  let offset = HEADER_BYTES;
  let index = 0;
  let decryptedBytes = 0;
  while (decryptedBytes < totalLength) {
    const lengthBytes = new Uint8Array(
      await file.slice(offset, offset + RECORD_LENGTH_BYTES).arrayBuffer(),
    );
    if (lengthBytes.length !== RECORD_LENGTH_BYTES)
      throw new Error("バックアップファイルが途中で切れています");
    const length = readLength(lengthBytes);
    const expectedLength = Math.min(CHUNK_BYTES, totalLength - decryptedBytes);
    if (length !== expectedLength) throw new Error("バックアップファイルが破損しています");
    offset += RECORD_LENGTH_BYTES;

    const iv = new Uint8Array(await file.slice(offset, offset + IV_BYTES).arrayBuffer());
    if (iv.length !== IV_BYTES) throw new Error("バックアップファイルが途中で切れています");
    offset += IV_BYTES;
    const encryptedBytes = length + 16;
    const encrypted = await file.slice(offset, offset + encryptedBytes).arrayBuffer();
    if (encrypted.byteLength !== encryptedBytes)
      throw new Error("バックアップファイルが途中で切れています");
    try {
      parts.push(
        await crypto.subtle.decrypt(
          {
            name: "AES-GCM",
            iv: toArrayBuffer(iv),
            additionalData: toArrayBuffer(associatedData(index, length, salt, totalLength)),
          },
          key,
          encrypted,
        ),
      );
    } catch {
      throw new Error("パスワードが違うか、バックアップファイルが破損しています");
    }
    offset += encryptedBytes;
    decryptedBytes += length;
    index++;
  }
  if (offset !== file.size) throw new Error("バックアップファイルに不正なデータがあります");
  return new Blob(parts);
}

export type BackupAttachment = {
  kind: "direct" | "group";
  messageId: string;
  fileName: string;
  fileType: string;
  size: number;
};

export type BackupMessageRecord = Record<string, unknown> & {
  id?: unknown;
  sender_id?: unknown;
  receiver_id?: unknown;
  group_id?: unknown;
  body?: unknown;
  created_at?: unknown;
  deleted_at?: unknown;
  image_path?: unknown;
  file_name?: unknown;
  file_type?: unknown;
  file_size?: unknown;
};

export type BackupData = {
  version: 1;
  userId: string;
  createdAt: string;
  directMessages: BackupMessageRecord[];
  groupMessages: BackupMessageRecord[];
  groups: Record<string, unknown>[];
  attachments: BackupAttachment[];
};

/** Pack validated JSON metadata followed by raw attachment bytes into one streamable Blob. */
export function createBackupPayload(data: BackupData, attachments: readonly Blob[]): Blob {
  if (data.attachments.length !== attachments.length)
    throw new Error("バックアップの添付ファイル情報が一致しません");
  const json = new TextEncoder().encode(JSON.stringify(data));
  const length = writeLength(json.length);
  return new Blob([toArrayBuffer(length), toArrayBuffer(json), ...attachments], {
    type: "application/octet-stream",
  });
}

/** Read the JSON manifest and expose attachment ranges as Blob slices without copying them. */
export async function readBackupPayload(
  payload: Blob,
): Promise<{ data: BackupData; attachments: Blob[] }> {
  const lengthBytes = new Uint8Array(await payload.slice(0, RECORD_LENGTH_BYTES).arrayBuffer());
  if (lengthBytes.length !== RECORD_LENGTH_BYTES)
    throw new Error("バックアップの内容が読み取れません");
  const jsonLength = readLength(lengthBytes);
  if (jsonLength < 2 || jsonLength > 256 * 1024 * 1024)
    throw new Error("バックアップの目録が不正です");
  const jsonBlob = payload.slice(RECORD_LENGTH_BYTES, RECORD_LENGTH_BYTES + jsonLength);
  let data: BackupData;
  try {
    const parsed: unknown = JSON.parse(await jsonBlob.text());
    if (!isRecord(parsed)) throw new Error("not an object");
    data = parsed as unknown as BackupData;
  } catch {
    throw new Error("バックアップの目録が読み取れません");
  }
  if (
    data.version !== 1 ||
    typeof data.userId !== "string" ||
    typeof data.createdAt !== "string" ||
    !Array.isArray(data.directMessages) ||
    !Array.isArray(data.groupMessages) ||
    !Array.isArray(data.groups) ||
    !Array.isArray(data.attachments) ||
    data.directMessages.length > 100_000 ||
    data.groupMessages.length > 100_000 ||
    data.groups.length > 10_000 ||
    data.attachments.length > 200_000 ||
    !data.directMessages.every(isRecord) ||
    !data.groupMessages.every(isRecord) ||
    !data.groups.every(isRecord)
  ) {
    throw new Error("対応していないバックアップ形式です");
  }

  let offset = RECORD_LENGTH_BYTES + jsonLength;
  const attachments: Blob[] = [];
  for (const entry of data.attachments) {
    if (
      !isRecord(entry) ||
      (entry.kind !== "direct" && entry.kind !== "group") ||
      typeof entry.messageId !== "string" ||
      typeof entry.fileName !== "string" ||
      typeof entry.fileType !== "string" ||
      !Number.isSafeInteger(entry.size) ||
      entry.size < 0 ||
      offset + entry.size > payload.size
    ) {
      throw new Error("バックアップの添付ファイル情報が不正です");
    }
    attachments.push(payload.slice(offset, offset + entry.size, entry.fileType));
    offset += entry.size;
  }
  if (offset !== payload.size) throw new Error("バックアップに不正なデータがあります");
  return { data, attachments };
}
