import { Button } from "@/components/ui/button";

export const QUICK_REPLIES = [
  "ありがとうございます！",
  "確認しました。",
  "少々お待ちください。",
  "今向かっています。",
  "何時ごろ到着しますか？",
  "後ほど連絡します。",
  "大丈夫です！",
  "よろしくお願いします。",
] as const;

type QuickRepliesProps = {
  onSelect: (text: string) => void;
};

/** Offers one-tap phrases that a chat composer can insert into its message body. */
export function QuickReplies({ onSelect }: QuickRepliesProps) {
  return (
    <section aria-labelledby="quick-replies-heading" className="min-w-0">
      <h2 id="quick-replies-heading" className="mb-2 text-xs font-medium text-muted-foreground">
        定型文
      </h2>
      <div role="group" aria-label="返信の定型文" className="flex flex-wrap gap-2">
        {QUICK_REPLIES.map((reply) => (
          <Button
            key={reply}
            type="button"
            size="sm"
            variant="secondary"
            className="h-auto min-h-9 whitespace-normal px-3 py-2 text-left leading-snug"
            onClick={() => onSelect(reply)}
          >
            {reply}
          </Button>
        ))}
      </div>
    </section>
  );
}
