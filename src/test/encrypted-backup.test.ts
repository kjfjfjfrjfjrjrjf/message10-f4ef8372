import { webcrypto } from "node:crypto";
import { Blob as NodeBlob, Buffer } from "node:buffer";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createBackupPayload,
  decryptBackup,
  encryptBackup,
  readBackupPayload,
  type BackupData,
} from "@/lib/encrypted-backup";

afterEach(() => vi.unstubAllGlobals());

function nodeBlob(bytes: Uint8Array): Blob {
  return new NodeBlob([Buffer.from(bytes)]) as unknown as Blob;
}

describe("encrypted backup payload", () => {
  it("encrypts and restores the manifest and attachment bytes", async () => {
    vi.stubGlobal("crypto", webcrypto);
    vi.stubGlobal("Blob", NodeBlob);
    const data: BackupData = {
      version: 1,
      userId: "user-1",
      createdAt: "2026-12-10T00:00:00.000Z",
      directMessages: [{ id: "message-1" }],
      groupMessages: [],
      groups: [],
      attachments: [
        {
          kind: "direct",
          messageId: "message-1",
          fileName: "photo.jpg",
          fileType: "image/jpeg",
          size: 5,
        },
      ],
    };
    const encrypted = await encryptBackup(
      createBackupPayload(data, [new Blob(["image"])]),
      "correct horse battery",
    );
    const restored = await readBackupPayload(
      await decryptBackup(encrypted, "correct horse battery"),
    );

    expect(restored.data).toEqual(data);
    expect(await restored.attachments[0]?.text()).toBe("image");
  });

  it("rejects a wrong password and truncated encrypted data", async () => {
    vi.stubGlobal("crypto", webcrypto);
    vi.stubGlobal("Blob", NodeBlob);
    const encrypted = await encryptBackup(new Blob(["private"]), "correct horse battery");

    await expect(decryptBackup(encrypted, "different safe password")).rejects.toThrow(
      "パスワードが違うか",
    );
    await expect(
      decryptBackup(encrypted.slice(0, encrypted.size - 1), "correct horse battery"),
    ).rejects.toThrow("途中で切れています");
  });

  it("rejects an invalid password length before encrypting", async () => {
    await expect(encryptBackup(new Blob(["data"]), "short")).rejects.toThrow("12文字以上");
  });

  it("rejects malformed decrypted manifests instead of rendering them", async () => {
    vi.stubGlobal("Blob", NodeBlob);
    const json = new TextEncoder().encode("null");
    const length = new Uint8Array(4);
    new DataView(length.buffer).setUint32(0, json.length);

    await expect(readBackupPayload(new Blob([length, json]))).rejects.toThrow(
      "バックアップの目録が読み取れません",
    );
  });

  it("authenticates multi-chunk archives and rejects altered length metadata", async () => {
    vi.stubGlobal("crypto", webcrypto);
    vi.stubGlobal("Blob", NodeBlob);
    const bytes = new Uint8Array(1024 * 1024 + 17);
    bytes[bytes.length - 1] = 123;
    const encrypted = await encryptBackup(nodeBlob(bytes), "correct horse battery");
    const decrypted = await decryptBackup(encrypted, "correct horse battery");
    const output = new Uint8Array(await decrypted.arrayBuffer());

    expect(output).toHaveLength(bytes.length);
    expect(output.at(-1)).toBe(123);

    const altered = new Uint8Array(await encrypted.arrayBuffer());
    const headerBytes = new TextEncoder().encode("SORATALK-BACKUP-1\n").length + 16 + 8;
    const secondChunkOffset = headerBytes + 4 + 12 + 1024 * 1024 + 16;
    altered[headerBytes - 1] = (altered[headerBytes - 1] ?? 0) - 1;
    altered[secondChunkOffset + 3] = (altered[secondChunkOffset + 3] ?? 0) - 1;
    await expect(decryptBackup(nodeBlob(altered), "correct horse battery")).rejects.toThrow();
  });
});
