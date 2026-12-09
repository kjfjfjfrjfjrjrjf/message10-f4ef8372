/* eslint-disable react-refresh/only-export-components -- buildForwardBody is a companion helper for this UI. */
import { useMemo, useRef, useState } from "react";
import { Share2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { notifyEvent } from "@/lib/notify.functions";
import { displayMentionText } from "@/lib/group-mentions";
import type { Group, Profile } from "@/lib/data";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
const MAX_FORWARD_RECIPIENTS = 20;

type ForwardTarget = {
  kind: "friend" | "group";
  id: string;
  name: string;
};

type ForwardResult = {
  sent: string[];
  failed: string[];
};

function targetKey(target: Pick<ForwardTarget, "kind" | "id">) {
  return `${target.kind}:${target.id}`;
}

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
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<ForwardResult | null>(null);
  const sendingRef = useRef(false);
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

  function resetDialog() {
    setQuery("");
    setSelected(new Set());
    setProgress(0);
    setResult(null);
  }

  function toggleTarget(target: ForwardTarget, checked: boolean | "indeterminate") {
    const key = targetKey(target);
    setSelected((current) => {
      const next = new Set(current);
      if (checked === true) {
        if (next.size < MAX_FORWARD_RECIPIENTS) next.add(key);
      } else {
        next.delete(key);
      }
      return next;
    });
    setResult(null);
  }

  async function forwardSelected() {
    if (sendingRef.current) return;
    const recipients = targets.filter((target) => selected.has(targetKey(target)));
    if (recipients.length === 0 || recipients.length > MAX_FORWARD_RECIPIENTS) return;

    sendingRef.current = true;
    setBusy(true);
    setProgress(0);
    setResult(null);
    const forwarded = buildForwardBody(body);
    const sent: string[] = [];
    const failed: string[] = [];

    try {
      for (const [index, target] of recipients.entries()) {
        setProgress(index + 1);
        try {
          const response =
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

          if (response.error) {
            failed.push(target.name);
            continue;
          }
          sent.push(target.name);
          void notifyEvent({
            data: {
              kind: target.kind === "friend" ? "message" : "group_message",
              id: response.data.id,
            },
          }).catch(() => {});
        } catch {
          failed.push(target.name);
        }
      }

      setResult({ sent, failed });
      setSelected(new Set());
      if (failed.length === 0) {
        toast.success(`${sent.length}件のトークへ転送しました`);
      } else if (sent.length > 0) {
        toast.error(`${sent.length}件転送、${failed.length}件は転送できませんでした`);
      } else {
        toast.error("転送できませんでした。通信状態や参加状況をご確認ください。");
      }
    } finally {
      sendingRef.current = false;
      setBusy(false);
    }
  }

  const selectedCount = selected.size;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        setOpen(next);
        if (!next) resetDialog();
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
            本文のみを選択したトークへ転送します。写真・動画・ファイル本体は共有されません。 最大
            {MAX_FORWARD_RECIPIENTS}件まで選択できます。
          </DialogDescription>
        </DialogHeader>
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="友だち・グループを検索"
          aria-label="転送先を検索"
          disabled={busy}
        />
        <p className="text-sm text-muted-foreground" aria-live="polite">
          選択中: {selectedCount}/{MAX_FORWARD_RECIPIENTS}件
        </p>
        <div className="max-h-72 space-y-1 overflow-y-auto">
          {targets.map((target) => {
            const key = targetKey(target);
            const checked = selected.has(key);
            const limitReached = selectedCount >= MAX_FORWARD_RECIPIENTS && !checked;
            return (
              <label
                key={key}
                className={`flex cursor-pointer items-center gap-3 rounded-md px-3 py-2 hover:bg-accent ${busy ? "opacity-60" : ""}`}
              >
                <Checkbox
                  checked={checked}
                  onCheckedChange={(value) => toggleTarget(target, value)}
                  disabled={busy || limitReached}
                  aria-label={`${target.name}を選択`}
                />
                <span className="min-w-0 flex-1">
                  <span className="mr-2 text-xs text-muted-foreground">
                    {target.kind === "friend" ? "友だち" : "グループ"}
                  </span>
                  <span className="truncate">{target.name}</span>
                </span>
              </label>
            );
          })}
          {targets.length === 0 && (
            <p className="p-3 text-center text-sm text-muted-foreground">
              転送できる相手がいません。
            </p>
          )}
        </div>
        {busy && (
          <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
            転送中… {progress}/{selectedCount}件
          </p>
        )}
        {result && (
          <div role="status" aria-live="polite" className="space-y-1 text-sm">
            <p>
              転送完了: 成功 {result.sent.length}件、失敗 {result.failed.length}件
            </p>
            {result.sent.length > 0 && (
              <p className="text-muted-foreground">転送済み: {result.sent.join("、")}</p>
            )}
            {result.failed.length > 0 && (
              <p className="text-destructive">転送できなかった宛先: {result.failed.join("、")}</p>
            )}
          </div>
        )}
        <div className="flex justify-end">
          <Button
            type="button"
            onClick={() => void forwardSelected()}
            disabled={busy || selectedCount === 0}
          >
            {busy ? "転送中…" : `選択した${selectedCount}件へ転送`}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
