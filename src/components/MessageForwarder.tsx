/* eslint-disable react-refresh/only-export-components -- buildForwardBody is a companion helper for this UI. */
import { useMemo, useState } from "react";
import { Share2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { notifyEvent } from "@/lib/notify.functions";
import { displayMentionText } from "@/lib/group-mentions";
import type { Group, Profile } from "@/lib/data";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

const PREFIX = "↪ 転送\n";

export function buildForwardBody(body: string): string {
  return `${PREFIX}${displayMentionText(body)
    .trim()
    .slice(0, 1000 - PREFIX.length)}`;
}

export function MessageForwarder({
  body,
  currentUserId,
  sourceKind,
  sourceId,
  friends,
  groups,
}: {
  body: string;
  currentUserId: string;
  sourceKind: "friend" | "group";
  sourceId: string;
  friends: readonly Profile[];
  groups: readonly Group[];
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const normalized = query.trim().toLocaleLowerCase("ja");
  const targets = useMemo(
    () =>
      [
        ...friends
          .filter((friend) => !(sourceKind === "friend" && friend.id === sourceId))
          .map((friend) => ({ kind: "friend" as const, id: friend.id, name: friend.display_name })),
        ...groups
          .filter((group) => !(sourceKind === "group" && group.id === sourceId))
          .map((group) => ({ kind: "group" as const, id: group.id, name: group.name })),
      ].filter((target) => !normalized || target.name.toLocaleLowerCase("ja").includes(normalized)),
    [friends, groups, normalized, sourceKind, sourceId],
  );

  if (!body.trim()) return null;

  async function forward(target: (typeof targets)[number]) {
    if (busy) return;
    setBusy(true);
    const forwarded = buildForwardBody(body);
    try {
      const result =
        target.kind === "friend"
          ? await supabase
              .from("messages")
              .insert({ sender_id: currentUserId, receiver_id: target.id, body: forwarded })
              .select("id")
              .single()
          : await supabase
              .from("group_messages")
              .insert({ sender_id: currentUserId, group_id: target.id, body: forwarded })
              .select("id")
              .single();
      if (result.error) {
        toast.error("転送できませんでした。参加状況をご確認ください。");
        return;
      }
      void notifyEvent({
        data: { kind: target.kind === "friend" ? "message" : "group_message", id: result.data.id },
      }).catch(() => {});
      toast.success(`${target.name}へ転送しました`);
      setOpen(false);
      setQuery("");
    } catch {
      toast.error("転送できませんでした。通信状態をご確認ください。");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setQuery("");
      }}
    >
      <DialogTrigger asChild>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="h-7 px-2 text-xs"
          aria-label="別のトークへ転送"
          title="本文を別のトークへ転送"
        >
          <Share2 className="h-3.5 w-3.5" />
          転送
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>別のトークへ転送</DialogTitle>
          <DialogDescription>
            本文のみを転送します。写真・動画・ファイル本体は共有されません。
          </DialogDescription>
        </DialogHeader>
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="友だち・グループを検索"
          aria-label="転送先を検索"
        />
        <div className="max-h-72 space-y-1 overflow-y-auto">
          {targets.map((target) => (
            <Button
              key={`${target.kind}:${target.id}`}
              type="button"
              variant="ghost"
              className="w-full justify-start"
              disabled={busy}
              onClick={() => void forward(target)}
            >
              <span className="mr-2 text-xs text-muted-foreground">
                {target.kind === "friend" ? "友だち" : "グループ"}
              </span>
              <span className="truncate">{target.name}</span>
            </Button>
          ))}
          {targets.length === 0 && (
            <p className="p-3 text-center text-sm text-muted-foreground">
              転送できる相手がいません。
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
