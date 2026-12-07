import { chatDay, chatDateLabel, startsChatDay } from "@/lib/chat-date";

export function ChatDateSeparator({
  current,
  previous,
}: {
  current: string;
  previous: string | undefined;
}) {
  if (!startsChatDay(current, previous)) return null;
  return (
    <div className="flex justify-center py-3">
      <time
        dateTime={chatDay(current)}
        className="rounded-full bg-card px-3 py-1 text-xs font-medium text-muted-foreground"
      >
        {chatDateLabel(current)}
      </time>
    </div>
  );
}
