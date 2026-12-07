import { useState } from "react";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import {
  createChatExportBlob,
  sanitizeChatExportFilename,
  type ChatExportMessage,
  type ChatExportParticipants,
} from "@/lib/chat-export";

const PAGE_SIZE = 500;
const MAX_MESSAGES = 50_000;
const EXPORT_COLUMNS = "sender_id, body, created_at, image_path, file_name, deleted_at";

type Props = {
  kind: "friend" | "group";
  conversationId: string;
  myId: string;
  conversationName: string;
  participants: ChatExportParticipants;
};

export function ChatExportButton({
  kind,
  conversationId,
  myId,
  conversationName,
  participants,
}: Props) {
  const [busy, setBusy] = useState(false);

  async function downloadHistory() {
    if (busy) return;
    setBusy(true);
    try {
      const messages: ChatExportMessage[] = [];
      for (let offset = 0; offset <= MAX_MESSAGES; offset += PAGE_SIZE) {
        const query =
          kind === "friend"
            ? supabase
                .from("messages")
                .select(EXPORT_COLUMNS)
                .or(
                  `and(sender_id.eq.${myId},receiver_id.eq.${conversationId}),and(sender_id.eq.${conversationId},receiver_id.eq.${myId})`,
                )
                .order("created_at", { ascending: true })
                .order("id", { ascending: true })
                .range(offset, offset + PAGE_SIZE - 1)
            : supabase
                .from("group_messages")
                .select(EXPORT_COLUMNS)
                .eq("group_id", conversationId)
                .order("created_at", { ascending: true })
                .order("id", { ascending: true })
                .range(offset, offset + PAGE_SIZE - 1);
        const { data, error } = await query;
        if (error) throw error;
        const page = (data ?? []) as ChatExportMessage[];
        if (offset >= MAX_MESSAGES) {
          if (page.length) throw new Error("履歴が多いため、一度に書き出せる上限を超えました。");
          break;
        }
        messages.push(...page);
        if (page.length < PAGE_SIZE) break;
      }

      const blob = createChatExportBlob(messages, participants);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = sanitizeChatExportFilename(conversationName);
      link.style.display = "none";
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast.success(`${messages.length.toLocaleString("ja-JP")}件を書き出しました`);
    } catch (error) {
      toast.error(
        error instanceof Error && error.message.includes("上限")
          ? error.message
          : "会話履歴を書き出せませんでした",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button
      type="button"
      size="icon"
      variant="ghost"
      aria-label={`${conversationName}のトークをテキストで書き出す`}
      title="トークをテキストで書き出す"
      disabled={busy}
      onClick={() => void downloadHistory()}
    >
      <Download className={`h-4 w-4 ${busy ? "animate-pulse" : ""}`} />
    </Button>
  );
}
