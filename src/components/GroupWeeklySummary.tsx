import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { summarizeByWeek, weekStart } from "@/lib/weekly-summary";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

const WEEKS = 8;
const label = (d: Date) => {
  const e = new Date(d);
  e.setDate(e.getDate() + 6);
  const f = (x: Date) => `${x.getMonth() + 1}/${x.getDate()}`;
  return `${f(d)}〜${f(e)}`;
};

export function GroupWeeklySummary({ groupId, groupName }: { groupId: string; groupName: string }) {
  const [open, setOpen] = useState(false);
  const q = useQuery({
    queryKey: ["group-weekly", groupId],
    enabled: open,
    queryFn: async () => {
      const from = weekStart(new Date());
      from.setDate(from.getDate() - 7 * (WEEKS - 1));
      const { data, error } = await supabase
        .from("group_messages")
        .select("body, sender_id, created_at")
        .eq("group_id", groupId)
        .is("deleted_at", null)
        .gte("created_at", from.toISOString())
        .order("created_at")
        .limit(2000);
      if (error) throw error;
      return summarizeByWeek(data ?? []);
    },
  });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="icon" variant="ghost" aria-label="週ごとのまとめ" title="週ごとのまとめ">
          <CalendarDays className="h-4 w-4" />
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>週ごとのまとめ</DialogTitle>
          <DialogDescription>
            「{groupName}」の直近{WEEKS}週間の会話の要点です（端末内で作成）。
          </DialogDescription>
        </DialogHeader>
        {q.isPending && <p role="status">まとめています…</p>}
        {q.isError && <p role="alert">まとめを作れませんでした</p>}
        {q.data?.length === 0 && (
          <p className="text-sm text-muted-foreground">この期間のメッセージはありません</p>
        )}
        <ul className="space-y-3">
          {q.data?.map((w) => (
            <li key={w.start.getTime()} className="rounded-lg border p-3">
              <div className="flex items-baseline justify-between gap-2 text-sm">
                <span className="font-bold">{label(w.start)}</span>
                <span className="text-xs text-muted-foreground">
                  {w.count}件・{w.people}人
                </span>
              </div>
              <p className="mt-1 break-words text-sm">{w.summary}</p>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

/** Always-visible summary of last week's conversation, refreshed automatically every week. */
export function GroupWeeklyBanner({ groupId }: { groupId: string }) {
  const [hidden, setHidden] = useState(false);
  const end = weekStart(new Date());
  const start = new Date(end);
  start.setDate(start.getDate() - 7);
  const q = useQuery({
    queryKey: ["group-weekly-banner", groupId, start.getTime()],
    staleTime: 60 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("group_messages")
        .select("body, sender_id, created_at")
        .eq("group_id", groupId)
        .is("deleted_at", null)
        .gte("created_at", start.toISOString())
        .lt("created_at", end.toISOString())
        .order("created_at")
        .limit(1000);
      if (error) throw error;
      return summarizeByWeek(data ?? [], 100)[0] ?? null;
    },
  });
  if (hidden || !q.data) return null;
  return (
    <div className="flex items-start gap-2 border-b bg-secondary/60 px-3 py-2 text-xs">
      <CalendarDays className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
      <p className="min-w-0 flex-1 break-words">
        <span className="font-bold">
          先週（{label(start)}）のまとめ・{q.data.count}件：
        </span>
        {q.data.summary}
      </p>
      <button
        type="button"
        className="shrink-0 text-muted-foreground"
        aria-label="まとめを閉じる"
        onClick={() => setHidden(true)}
      >
        ×
      </button>
    </div>
  );
}
