import {
  Bell,
  BookUser,
  CircleHelp,
  Clock,
  Download,
  History,
  Images,
  Mail,
  Maximize2,
  Minimize2,
  NotebookPen,
  Phone,
  Pin,
  Search,
  Video,
  UsersRound,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { localizedUiText } from "@/lib/app-i18n";
import { useUiPreferences } from "@/lib/ui-preferences";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

type ChatKind = "friend" | "group";
type HelpItem = { icon: LucideIcon; label: string; description: string };

const englishHelp: Record<string, string> = {
  チャットの大画面表示: "Focus chat view",
  未読にする: "Mark as unread",
  トークを固定: "Pin conversation",
  共有アルバム: "Shared album",
  通知: "Notifications",
  トーク内検索: "Search conversation",
  過去のメッセージ検索: "Search message history",
  履歴を書き出す: "Export history",
  予約送信: "Scheduled messages",
  音声通話: "Voice call",
  ビデオ通話: "Video call",
  週ごとのまとめ: "Weekly summary",
  "アルバム・ノート": "Albums and notes",
  グループ名簿: "Group roster",
  グループ情報: "Group information",
};

const englishDescription: Record<string, string> = {
  "一覧と下部メニューを隠します。Escキーか縮小ボタンで通常表示に戻れます。":
    "Hide the list and bottom navigation. Press Esc or the restore button to return.",
  "この端末で未読にして、トーク一覧へ戻ります。":
    "Mark it unread on this device and return to the conversation list.",
  "トーク一覧の上に固定したり、固定を解除したりします。":
    "Pin or unpin the conversation at the top of the list.",
  "このフレンドと共有した写真をまとめて見ます。": "View photos shared with this friend.",
  "このフレンドからの通知をオン・オフします。": "Turn notifications from this friend on or off.",
  "このグループからの通知をオン・オフします。": "Turn notifications from this group on or off.",
  "今読み込まれているメッセージから言葉を探します。":
    "Find words in the messages currently loaded.",
  "キーワード、送信者、日付で過去のメッセージを探します。":
    "Search older messages by keyword, sender, or date.",
  "トーク履歴をテキストファイルで保存します。": "Save the conversation history as a text file.",
  "グループのトーク履歴をテキストファイルで保存します。":
    "Save the group conversation history as a text file.",
  "指定した日時にメッセージを送ります。": "Send a message at the selected time.",
  "相手と音声通話を始めます。": "Start a voice call.",
  "相手とビデオ通話を始めます。": "Start a video call.",
  "グループ内の会話を週ごとに振り返ります。": "Review group conversations by week.",
  "写真をまとめたり、グループの共有ノートを見たりします。":
    "Organize photos and view shared group notes.",
  "メンバーを確認し、まだフレンドでない人へ申請できます。":
    "View members and send requests to people who are not friends yet.",
  "グループ名や招待、参加申請を確認・管理します。":
    "Review and manage the group name, invitations, and join requests.",
};

const friendItems: HelpItem[] = [
  {
    icon: Maximize2,
    label: "チャットの大画面表示",
    description: "一覧と下部メニューを隠します。Escキーか縮小ボタンで通常表示に戻れます。",
  },
  { icon: Mail, label: "未読にする", description: "この端末で未読にして、トーク一覧へ戻ります。" },
  {
    icon: Pin,
    label: "トークを固定",
    description: "トーク一覧の上に固定したり、固定を解除したりします。",
  },
  {
    icon: Images,
    label: "共有アルバム",
    description: "このフレンドと共有した写真をまとめて見ます。",
  },
  { icon: Bell, label: "通知", description: "このフレンドからの通知をオン・オフします。" },
  {
    icon: Search,
    label: "トーク内検索",
    description: "今読み込まれているメッセージから言葉を探します。",
  },
  {
    icon: History,
    label: "過去のメッセージ検索",
    description: "キーワード、送信者、日付で過去のメッセージを探します。",
  },
  {
    icon: Download,
    label: "履歴を書き出す",
    description: "トーク履歴をテキストファイルで保存します。",
  },
  { icon: Clock, label: "予約送信", description: "指定した日時にメッセージを送ります。" },
  { icon: Phone, label: "音声通話", description: "相手と音声通話を始めます。" },
  { icon: Video, label: "ビデオ通話", description: "相手とビデオ通話を始めます。" },
];

const groupItems: HelpItem[] = [
  {
    icon: Maximize2,
    label: "チャットの大画面表示",
    description: "一覧と下部メニューを隠します。Escキーか縮小ボタンで通常表示に戻れます。",
  },
  { icon: Mail, label: "未読にする", description: "この端末で未読にして、トーク一覧へ戻ります。" },
  {
    icon: Pin,
    label: "トークを固定",
    description: "トーク一覧の上に固定したり、固定を解除したりします。",
  },
  { icon: Bell, label: "通知", description: "このグループからの通知をオン・オフします。" },
  {
    icon: Search,
    label: "トーク内検索",
    description: "今読み込まれているメッセージから言葉を探します。",
  },
  {
    icon: History,
    label: "過去のメッセージ検索",
    description: "キーワード、送信者、日付で過去のメッセージを探します。",
  },
  {
    icon: Download,
    label: "履歴を書き出す",
    description: "グループのトーク履歴をテキストファイルで保存します。",
  },
  { icon: Clock, label: "週ごとのまとめ", description: "グループ内の会話を週ごとに振り返ります。" },
  {
    icon: NotebookPen,
    label: "アルバム・ノート",
    description: "写真をまとめたり、グループの共有ノートを見たりします。",
  },
  {
    icon: BookUser,
    label: "グループ名簿",
    description: "メンバーを確認し、まだフレンドでない人へ申請できます。",
  },
  {
    icon: UsersRound,
    label: "グループ情報",
    description: "グループ名や招待、参加申請を確認・管理します。",
  },
];

export function ChatDisplayToggle({
  enabled,
  onToggle,
}: {
  enabled: boolean;
  onToggle: () => void;
}) {
  const { language } = useUiPreferences();
  const label = enabled
    ? localizedUiText(language, "通常表示に戻す（Esc）", "Restore normal view (Esc)")
    : localizedUiText(language, "チャットだけ大画面にする", "Focus on chat");
  return (
    <Button
      size="icon"
      variant="ghost"
      aria-label={label}
      aria-pressed={enabled}
      title={label}
      onClick={onToggle}
    >
      {enabled ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
    </Button>
  );
}

export function ChatToolbarHelp({ kind }: { kind: ChatKind }) {
  const { language } = useUiPreferences();
  const items = kind === "friend" ? friendItems : groupItems;
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button
          size="icon"
          variant="ghost"
          aria-label={localizedUiText(language, "トークのボタンの説明", "Conversation controls")}
          title={localizedUiText(language, "トークのボタンの説明", "Conversation controls")}
        >
          <CircleHelp className="h-4 w-4" />
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {localizedUiText(language, "トークのボタンの説明", "Conversation controls")}
          </DialogTitle>
          <DialogDescription>
            {localizedUiText(
              language,
              "アイコンを押すと使える機能です。",
              "Available actions for each icon.",
            )}
          </DialogDescription>
        </DialogHeader>
        <ul className="mt-2 space-y-3">
          {items.map(({ icon: Icon, label, description }) => (
            <li key={label} className="flex items-start gap-3 rounded-xl bg-muted/60 p-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-background text-primary">
                <Icon className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold">
                  {localizedUiText(language, label, englishHelp[label] ?? label)}
                </span>
                <span className="mt-0.5 block text-xs text-muted-foreground">
                  {localizedUiText(
                    language,
                    description,
                    englishDescription[description] ?? description,
                  )}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
