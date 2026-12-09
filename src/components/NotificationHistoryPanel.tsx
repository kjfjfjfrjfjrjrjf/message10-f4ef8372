import { useEffect, useState } from "react";
import { CheckCheck, Bell, Trash2 } from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import {
  clearNotificationHistory,
  getNotificationHistory,
  markAllNotificationsRead,
  markNotificationHistoryRead,
  subscribeToNotificationHistory,
  type NotificationHistoryItem,
} from "@/lib/notification-history";

const kindLabel: Record<NotificationHistoryItem["kind"], string> = {
  message: "メッセージ",
  group_message: "グループ",
  call: "通話",
  friend_request: "フレンド申請",
};

export function NotificationHistoryPanel({ userId }: { userId: string }) {
  const navigate = useNavigate();
  const [items, setItems] = useState<NotificationHistoryItem[]>([]);

  useEffect(() => {
    const refresh = () => setItems(getNotificationHistory(userId));
    refresh();
    return subscribeToNotificationHistory(refresh);
  }, [userId]);

  return (
    <section
      className="rounded-3xl bg-card p-6 shadow-soft"
      aria-labelledby="notification-history-heading"
    >
      <div className="flex items-center gap-2">
        <Bell className="h-4 w-4 text-primary" />
        <h2 id="notification-history-heading" className="font-bold">
          通知履歴
        </h2>
        <span className="mr-auto text-xs text-muted-foreground">{items.length}件</span>
        {items.some((item) => !item.read) && (
          <Button size="sm" variant="ghost" onClick={() => markAllNotificationsRead(userId)}>
            <CheckCheck className="h-4 w-4" />
            すべて既読
          </Button>
        )}
        {items.length > 0 && (
          <Button
            size="sm"
            variant="ghost"
            className="text-destructive"
            onClick={() => clearNotificationHistory(userId)}
          >
            <Trash2 className="h-4 w-4" />
            削除
          </Button>
        )}
      </div>
      {items.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">まだ通知はありません。</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {items.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                className={`w-full rounded-2xl border p-3 text-left transition-colors hover:bg-muted ${item.read ? "opacity-70" : "border-primary/40 bg-primary/5"}`}
                onClick={() => {
                  markNotificationHistoryRead(userId, item.id);
                  navigate({ to: item.url });
                }}
              >
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <span>{kindLabel[item.kind]}</span>
                  <time dateTime={item.createdAt}>
                    {new Date(item.createdAt).toLocaleString("ja-JP", {
                      month: "numeric",
                      day: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </time>
                  {!item.read && <span className="ml-auto font-bold text-primary">新着</span>}
                </div>
                <p className="mt-1 font-bold">{item.title}</p>
                <p className="mt-0.5 truncate text-sm text-muted-foreground">{item.body}</p>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
