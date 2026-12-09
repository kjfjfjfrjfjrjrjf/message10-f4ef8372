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
  const label = enabled ? "通常表示に戻す（Esc）" : "チャットだけ大画面にする";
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
  const items = kind === "friend" ? friendItems : groupItems;
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button
          size="icon"
          variant="ghost"
          aria-label="トークのボタンの説明"
          title="トークのボタンの説明"
        >
          <CircleHelp className="h-4 w-4" />
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>トークのボタンの説明</DialogTitle>
          <DialogDescription>アイコンを押すと使える機能です。</DialogDescription>
        </DialogHeader>
        <ul className="mt-2 space-y-3">
          {items.map(({ icon: Icon, label, description }) => (
            <li key={label} className="flex items-start gap-3 rounded-xl bg-muted/60 p-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-background text-primary">
                <Icon className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold">{label}</span>
                <span className="mt-0.5 block text-xs text-muted-foreground">{description}</span>
              </span>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
