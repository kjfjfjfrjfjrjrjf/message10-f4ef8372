import { useMemo, useState } from "react";
import { Download, FileKey2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import {
  createBackupPayload,
  decryptBackup,
  encryptBackup,
  readBackupPayload,
  type BackupAttachment,
  type BackupData,
  type BackupMessageRecord,
} from "@/lib/encrypted-backup";
import type { Tables } from "@/integrations/supabase/types";

const PAGE_SIZE = 1000;
const MAX_MESSAGES = 100_000;
type DirectMessage = Tables<"messages">;
type GroupMessage = Tables<"group_messages">;
type BackupPreview = {
  data: BackupData;
  attachments: Map<string, { blob: Blob; meta: BackupAttachment }>;
};
type PreviewMessage = { kind: "direct" | "group"; row: BackupMessageRecord };

function tombstone<T extends { deleted_at: string | null }>(message: T): T {
  return message.deleted_at
    ? ({
        ...message,
        body: "",
        image_path: null,
        file_name: null,
        file_type: null,
        file_size: null,
      } as T)
    : message;
}

function attachmentKey(kind: BackupAttachment["kind"], messageId: string): string {
  return `${kind}:${messageId}`;
}

async function loadDirectMessages(userId: string): Promise<DirectMessage[]> {
  const rows: DirectMessage[] = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await supabase
      .from("messages")
      .select("*")
      .or(`sender_id.eq.${userId},receiver_id.eq.${userId}`)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1);
    if (error) throw error;
    const page = data ?? [];
    if (offset >= MAX_MESSAGES && page.length)
      throw new Error("トーク履歴が多いため、10万件までのバックアップ上限を超えています");
    rows.push(...page);

    if (page.length < PAGE_SIZE) return rows;
  }
}

async function loadGroupMessages(groupIds: string[]): Promise<GroupMessage[]> {
  const rows: GroupMessage[] = [];
  for (let groupOffset = 0; groupOffset < groupIds.length; groupOffset += 100) {
    const batch = groupIds.slice(groupOffset, groupOffset + 100);
    for (let offset = 0; ; offset += PAGE_SIZE) {
      const { data, error } = await supabase
        .from("group_messages")
        .select("*")
        .in("group_id", batch)
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .range(offset, offset + PAGE_SIZE - 1);
      if (error) throw error;
      const page = data ?? [];
      if (rows.length + page.length > MAX_MESSAGES)
        throw new Error("グループ履歴が多いため、10万件までのバックアップ上限を超えています");
      rows.push(...page);
      if (page.length < PAGE_SIZE) break;
    }
  }
  return rows;
}

async function loadGroups(groupIds: string[]) {
  const rows: Tables<"chat_groups">[] = [];
  for (let offset = 0; offset < groupIds.length; offset += 100) {
    const { data, error } = await supabase
      .from("chat_groups")
      .select("*")
      .in("id", groupIds.slice(offset, offset + 100));
    if (error) throw error;
    rows.push(...(data ?? []));
  }
  return rows;
}

async function loadGroupIds(userId: string): Promise<string[]> {
  const ids: string[] = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await supabase
      .from("group_members")
      .select("group_id")
      .eq("user_id", userId)
      .order("group_id")
      .range(offset, offset + PAGE_SIZE - 1);
    if (error) throw error;
    const page = data ?? [];
    ids.push(...page.map((row) => row.group_id));
    if (ids.length > 10_000) throw new Error("参加グループが多すぎるため、バックアップできません");
    if (page.length < PAGE_SIZE) return ids;
  }
}

function archiveFilename(): string {
  return `soratalk-backup-${new Date().toISOString().slice(0, 10)}.soratalk-backup`;
}

export function EncryptedBackupPanel({ userId }: { userId: string }) {
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [preview, setPreview] = useState<BackupPreview | null>(null);
  const [previewLimit, setPreviewLimit] = useState(50);

  async function createBackup() {
    if (password.length < 12) {
      toast.error("バックアップ用パスワードは12文字以上にしてください");
      return;
    }
    if (password !== confirmation) {
      toast.error("確認用パスワードが一致しません");
      return;
    }
    setBusy(true);
    setProgress("トーク履歴を取得中");
    try {
      const directMessages = await loadDirectMessages(userId);
      const groupIds = await loadGroupIds(userId);
      const [groupMessages, groups] = await Promise.all([
        groupIds.length ? loadGroupMessages(groupIds) : Promise.resolve([]),
        loadGroups(groupIds),
      ]);

      const attachments: BackupAttachment[] = [];
      const attachmentBlobs: Blob[] = [];
      let totalAttachmentBytes = 0;
      const rows = [
        ...directMessages.map((message) => ({ kind: "direct" as const, message })),
        ...groupMessages.map((message) => ({ kind: "group" as const, message })),
      ];
      for (let index = 0; index < rows.length; index++) {
        const entry = rows[index]!;
        const message = entry.message;
        if (message.deleted_at || !message.image_path) continue;
        setProgress(`添付ファイルを取得中 ${index + 1}/${rows.length}`);
        const { data, error } = await supabase.storage
          .from("chat-images")
          .download(message.image_path);
        if (error) throw new Error(`添付ファイルを取得できませんでした: ${error.message}`);
        if (!data) throw new Error("添付ファイルを取得できませんでした");
        totalAttachmentBytes += data.size;
        if (totalAttachmentBytes > 5 * 1024 ** 3)
          throw new Error("添付ファイルの合計が5GBを超えるため、バックアップできません");
        attachments.push({
          kind: entry.kind,
          messageId: message.id,
          fileName: message.file_name ?? "attachment",
          fileType: message.file_type || data.type || "application/octet-stream",
          size: data.size,
        });
        attachmentBlobs.push(data);
      }

      const data: BackupData = {
        version: 1,
        userId,
        createdAt: new Date().toISOString(),
        directMessages: directMessages.map(tombstone),
        groupMessages: groupMessages.map(tombstone),
        groups: groups.map((group) => ({ ...group })),
        attachments,
      };
      setProgress("バックアップを暗号化中");
      const encrypted = await encryptBackup(createBackupPayload(data, attachmentBlobs), password);
      const url = URL.createObjectURL(encrypted);
      const link = document.createElement("a");
      link.href = url;
      link.download = archiveFilename();
      link.style.display = "none";
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast.success("暗号化バックアップを作成しました");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "バックアップを作成できませんでした");
    } finally {
      setProgress("");
      setBusy(false);
    }
  }

  async function restoreBackup() {
    if (!file) {
      toast.error("バックアップファイルを選択してください");
      return;
    }
    if (password.length < 12) {
      toast.error("バックアップ用パスワードは12文字以上にしてください");
      return;
    }
    setBusy(true);
    setProgress("バックアップを復号中");
    try {
      const { data, attachments } = await readBackupPayload(await decryptBackup(file, password));
      if (data.userId !== userId)
        throw new Error("このバックアップは現在のアカウントのものではありません");
      const attachmentMap = new Map<string, { blob: Blob; meta: BackupAttachment }>();
      data.attachments.forEach((meta, index) => {
        const key = attachmentKey(meta.kind, meta.messageId);
        if (attachmentMap.has(key)) throw new Error("バックアップに重複した添付情報があります");
        attachmentMap.set(key, { blob: attachments[index]!, meta });
      });
      setPreview({ data, attachments: attachmentMap });
      setPreviewLimit(50);
      toast.success("暗号化バックアップをこの画面に復元しました");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "バックアップを復元できませんでした");
    } finally {
      setProgress("");
      setBusy(false);
    }
  }

  function saveAttachment(blob: Blob, fileName: string) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName.replace(/[<>:"/\\|?*]/g, "_").slice(0, 120) || "attachment";
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const archiveMessages = useMemo<PreviewMessage[]>(
    () =>
      preview
        ? [
            ...preview.data.directMessages.map((row) => ({ kind: "direct" as const, row })),
            ...preview.data.groupMessages.map((row) => ({ kind: "group" as const, row })),
          ].sort((a, b) => {
            const left = Date.parse(String(a.row["created_at"] ?? ""));
            const right = Date.parse(String(b.row["created_at"] ?? ""));
            return (Number.isFinite(left) ? left : 0) - (Number.isFinite(right) ? right : 0);
          })
        : [],
    [preview],
  );
  const visibleMessages = useMemo(
    () => archiveMessages.slice(-previewLimit),
    [archiveMessages, previewLimit],
  );

  return (
    <section className="space-y-3 rounded-3xl bg-card p-6 shadow-soft">
      <h2 className="flex items-center gap-2 font-bold">
        <FileKey2 className="h-5 w-5 text-primary" />
        暗号化バックアップ
      </h2>
      <p className="text-sm text-muted-foreground">
        トーク履歴と添付ファイルを端末で暗号化して保存します。復号パスワードはサーバーに送信されず、忘れると復元できません。
        復元時はこの画面で履歴と添付を閲覧・保存できます。サーバー上の履歴は変更しません。
      </p>
      <Input
        type="password"
        autoComplete="new-password"
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        placeholder="バックアップ用パスワード（12文字以上）"
      />
      <Input
        type="password"
        autoComplete="new-password"
        value={confirmation}
        onChange={(event) => setConfirmation(event.target.value)}
        placeholder="作成時はパスワードを再入力"
      />
      <Button
        type="button"
        className="w-full rounded-full"
        disabled={busy || password.length < 12 || password !== confirmation}
        onClick={() => void createBackup()}
      >
        <Download className="h-4 w-4" />
        暗号化バックアップを作成
      </Button>
      <Input
        type="file"
        accept=".soratalk-backup,application/octet-stream"
        onChange={(event) => setFile(event.target.files?.[0] ?? null)}
        aria-label="復元するバックアップファイル"
      />
      <Button
        type="button"
        variant="outline"
        className="w-full rounded-full"
        disabled={busy || !file || password.length < 12}
        onClick={() => void restoreBackup()}
      >
        <Upload className="h-4 w-4" />
        復号して履歴を復元
      </Button>
      {progress && <p className="text-center text-xs text-muted-foreground">{progress}</p>}
      {preview && (
        <div className="space-y-3 border-t pt-4">
          <p className="text-sm font-semibold">
            復元した履歴: {archiveMessages.length.toLocaleString("ja-JP")}件
          </p>
          <div className="max-h-[28rem] space-y-2 overflow-y-auto">
            {visibleMessages.map(({ kind, row }, index) => {
              const id = typeof row["id"] === "string" ? row["id"] : String(index);
              const groupId = typeof row["group_id"] === "string" ? row["group_id"] : "";
              const group = preview.data.groups.find((item) => item["id"] === groupId);
              const conversation =
                kind === "group"
                  ? typeof group?.["name"] === "string"
                    ? group["name"]
                    : "グループトーク"
                  : "個人トーク";
              const sender = row["sender_id"] === userId ? "あなた" : "相手";
              const date = new Date(String(row["created_at"] ?? ""));
              const timestamp = Number.isFinite(date.getTime())
                ? date.toLocaleString("ja-JP")
                : "日時不明";
              const deleted = Boolean(row["deleted_at"]);
              const body = deleted
                ? "削除済みのメッセージ"
                : typeof row["body"] === "string"
                  ? row["body"]
                  : "";
              const attachment =
                !deleted && id ? preview.attachments.get(attachmentKey(kind, id)) : undefined;
              return (
                <article key={`${kind}:${id}`} className="rounded-xl border p-3 text-sm">
                  <p className="text-xs text-muted-foreground">
                    {conversation} · {sender} · {timestamp}
                  </p>
                  {body && <p className="mt-1 whitespace-pre-wrap break-words">{body}</p>}
                  {attachment && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="mt-2"
                      onClick={() => saveAttachment(attachment.blob, attachment.meta.fileName)}
                    >
                      <Download className="h-4 w-4" />
                      {attachment.meta.fileName || "添付ファイルを保存"}
                    </Button>
                  )}
                </article>
              );
            })}
          </div>
          {archiveMessages.length > previewLimit && (
            <Button
              type="button"
              variant="outline"
              className="w-full"
              onClick={() => setPreviewLimit((limit) => limit + 50)}
            >
              さらに古い履歴を表示
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
