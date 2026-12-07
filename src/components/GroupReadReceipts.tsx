import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { readTime } from "@/components/MessageTools";

export type ReadReceipt = {
  message_id: string;
  user_id: string;
  read_at: string | null;
  profiles: { display_name: string } | null;
};
const hm = (d: string) =>
  new Date(d).toLocaleTimeString("ja-JP", { hour: "2-digit", minute: "2-digit" });

/** Read count with the latest read time on the bubble; tap for who read it when, and who hasn't yet. */
export function GroupReadReceipts({
  receipts,
  unread = [],
}: {
  receipts: ReadReceipt[];
  unread?: string[];
}) {
  const sorted = [...receipts].sort((a, b) => (a.read_at ?? "").localeCompare(b.read_at ?? ""));
  const latest = sorted.filter((r) => r.read_at).at(-1)?.read_at;
  const all = receipts.length > 0 && unread.length === 0;
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button
          size="sm"
          variant="ghost"
          className="h-6 px-1 text-xs"
          aria-label="既読者と時刻を確認"
        >
          {receipts.length
            ? `${all ? "全員既読" : `既読 ${receipts.length}`}${latest ? ` ${hm(latest)}` : ""}`
            : "未読"}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>既読者と時刻</DialogTitle>
          <DialogDescription>それぞれが最初に読んだ時刻です。</DialogDescription>
        </DialogHeader>
        <div className="max-h-[60dvh] space-y-4 overflow-y-auto">
          <section>
            <h3 className="mb-2 text-sm font-bold">既読 {receipts.length}人</h3>
            {sorted.length === 0 ? (
              <p className="text-sm text-muted-foreground">まだ誰も読んでいません</p>
            ) : (
              <ul className="space-y-3">
                {sorted.map((receipt) => (
                  <li
                    key={receipt.user_id}
                    className="flex flex-wrap justify-between gap-2 border-b pb-2"
                  >
                    <span className="break-all font-bold">
                      {receipt.profiles?.display_name ?? "退出したメンバー"}
                    </span>
                    <span className="text-sm text-muted-foreground">
                      {receipt.read_at ? (
                        <time dateTime={receipt.read_at}>{readTime(receipt.read_at)}</time>
                      ) : (
                        "既読（過去の時刻は未記録）"
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          {unread.length > 0 && (
            <section>
              <h3 className="mb-2 text-sm font-bold">未読 {unread.length}人</h3>
              <ul className="space-y-2">
                {unread.map((name, i) => (
                  <li key={`${name}-${i}`} className="break-all text-sm text-muted-foreground">
                    {name}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
