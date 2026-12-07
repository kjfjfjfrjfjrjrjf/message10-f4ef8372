import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, Paperclip } from "lucide-react";
import { AttachmentLibrary } from "@/components/AttachmentLibrary";

export const Route = createFileRoute("/_authenticated/attachments")({
  head: () => ({
    meta: [
      { title: "添付ファイル｜そらトーク" },
      { name: "description", content: "写真・動画・音声・ZIPなどの添付ファイルを管理" },
      { property: "og:title", content: "添付ファイル｜そらトーク" },
      { property: "og:description", content: "写真・動画・音声・ZIPなどの添付ファイルを管理" },
      { property: "og:type", content: "website" },
    ],
  }),
  component: AttachmentsPage,
});

function AttachmentsPage() {
  const { userId } = Route.useRouteContext();

  return (
    <div className="mx-auto w-full max-w-4xl space-y-4">
      <header className="rounded-3xl bg-card p-5 shadow-soft">
        <Link
          to="/settings"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" /> 設定へ戻る
        </Link>
        <h1 className="mt-3 flex items-center gap-2 text-xl font-bold">
          <Paperclip className="h-5 w-5 text-primary" /> 添付ファイル一覧
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          写真・動画・音声・ZIP・その他のファイルを、共有日時と共有元つきで確認できます。
        </p>
      </header>
      <AttachmentLibrary userId={userId} />
    </div>
  );
}
