import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Pin, PinOff, SmilePlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { REACTION_EMOJIS, getPins, setPinned, type ReactionCount } from "@/lib/chat-extras";
import { getProfiles } from "@/lib/data";

/** Small button beside a message that opens the emoji choices. */
export function ReactionPicker({
  onPick,
  side,
}: {
  onPick: (emoji: string) => void;
  side: "left" | "right";
}) {
  const [open, setOpen] = useState(false);
  return (
    <span className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="リアクションを付ける"
        aria-expanded={open}
        className="rounded-full p-1.5 text-muted-foreground opacity-60 hover:bg-card hover:text-primary group-hover:opacity-100"
      >
        <SmilePlus className="h-3.5 w-3.5" />
      </button>
      {open && (
        <>
          <button
            type="button"
            aria-label="リアクションを閉じる"
            className="fixed inset-0 z-10 cursor-default"
            onClick={() => setOpen(false)}
          />
          <span
            className={`absolute bottom-full z-20 mb-1 flex gap-0.5 rounded-full border bg-card p-1 shadow-soft ${side === "right" ? "right-0" : "left-0"}`}
          >
            {REACTION_EMOJIS.map((e) => (
              <button
                key={e}
                type="button"
                aria-label={`${e} を付ける`}
                onClick={() => {
                  setOpen(false);
                  onPick(e);
                }}
                className="flex h-8 w-8 items-center justify-center rounded-full text-lg transition-transform hover:scale-125 hover:bg-muted"
              >
                {e}
              </button>
            ))}
          </span>
        </>
      )}
    </span>
  );
}

/** The reactions already on a message; tapping one adds or removes mine. */
export function ReactionChips({
  items,
  onToggle,
}: {
  items: ReactionCount[];
  onToggle: (emoji: string) => void;
}) {
  const [showParticipants, setShowParticipants] = useState(false);
  const userIds = useMemo(
    () => [...new Set(items.flatMap((item) => item.userIds))].sort(),
    [items],
  );
  const profiles = useQuery({
    queryKey: ["reaction-profiles", userIds],
    queryFn: () => getProfiles(userIds),
    enabled: userIds.length > 0,
    staleTime: 5 * 60 * 1000,
  });
  const names = new Map((profiles.data ?? []).map((profile) => [profile.id, profile.display_name]));
  if (!items.length) return null;
  return (
    <div className="mt-1">
      <div className="flex flex-wrap items-center gap-1">
        {items.map((r) => (
          <button
            key={r.emoji}
            type="button"
            onClick={() => onToggle(r.emoji)}
            aria-pressed={r.mine}
            aria-label={`${r.emoji} ${r.count}件${r.userIds.length ? `、${r.userIds.map((id) => names.get(id) ?? "メンバー").join("、")}` : ""}`}
            title={`${r.emoji}：${r.userIds.map((id) => names.get(id) ?? "メンバー").join("、")}`}
            className={`flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-bold ${r.mine ? "border-primary bg-secondary text-primary" : "bg-card text-muted-foreground"}`}
          >
            <span className="text-sm">{r.emoji}</span>
            {r.count}
          </button>
        ))}
        <button
          type="button"
          aria-expanded={showParticipants}
          aria-label={showParticipants ? "リアクション参加者を隠す" : "リアクション参加者を表示"}
          onClick={() => setShowParticipants((visible) => !visible)}
          className="rounded-full px-2 py-1 text-[10px] text-muted-foreground underline underline-offset-2 hover:text-foreground"
        >
          {showParticipants ? "参加者を隠す" : "参加者"}
        </button>
      </div>
      {showParticipants && (
        <ul className="mt-1 space-y-1 rounded-lg border bg-card px-2 py-1 text-[11px] text-muted-foreground">
          {items.map((item) => (
            <li key={item.emoji} className="break-words">
              <span aria-hidden="true">{item.emoji}</span>{" "}
              {item.userIds.map((id) => names.get(id) ?? "メンバー").join("、")}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Header button that keeps this conversation at the top of the list. */
export function PinButton({ kind, id }: { kind: "friend" | "group"; id: string }) {
  const qc = useQueryClient();
  const pins = useQuery({ queryKey: ["pins"], queryFn: getPins });
  const pinned = (pins.data?.[kind] ?? []).includes(id);
  async function toggle() {
    try {
      await setPinned(kind, id, !pinned);
      await qc.invalidateQueries({ queryKey: ["pins"] });
      toast(pinned ? "ピン留めを外しました" : "いちばん上にピン留めしました");
    } catch {
      toast.error("変更できませんでした");
    }
  }
  return (
    <Button
      size="icon"
      variant="ghost"
      aria-pressed={pinned}
      aria-label={pinned ? "ピン留めを外す" : "このトークをピン留めする"}
      onClick={toggle}
    >
      {pinned ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}
    </Button>
  );
}
