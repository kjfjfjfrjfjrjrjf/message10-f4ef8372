import { createFileRoute, Link } from "@tanstack/react-router";
import { Cloud, KeyRound, MessageCircle, Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useResumeSession } from "@/hooks/use-resume-session";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "そらトーク｜15桁コードでつながるメッセージ＆通話" },
      {
        name: "description",
        content: "自分だけの15桁コードでフレンド申請。メッセージ、音声通話、ビデオ会議がひとつに。",
      },
      { property: "og:title", content: "そらトーク" },
      {
        property: "og:description",
        content: "15桁コードでフレンドとつながるメッセージ＆通話アプリ",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Index() {
  const checking = useResumeSession();
  if (checking)
    return (
      <div
        role="status"
        className="flex min-h-screen items-center justify-center bg-sky text-muted-foreground"
      >
        そらトークを開いています…
      </div>
    );
  const items = [
    { icon: KeyRound, t: "15桁の専用コード", d: "コードを教え合うだけでフレンド申請" },
    { icon: MessageCircle, t: "リアルタイムチャット", d: "フレンドとすぐにメッセージ" },
    { icon: Video, t: "通話・ビデオ会議", d: "1対1も、みんなでも" },
  ];
  return (
    <div className="min-h-screen bg-sky px-6">
      <div className="mx-auto flex max-w-4xl flex-col items-center py-24 text-center">
        <div className="mb-6 flex h-20 w-20 items-center justify-center rounded-3xl bg-primary text-primary-foreground shadow-soft">
          <Cloud className="h-10 w-10" />
        </div>
        <h1 className="text-5xl font-extrabold tracking-tight text-foreground md:text-6xl">
          そらトーク
        </h1>
        <p className="mt-4 max-w-md text-lg text-muted-foreground">
          空のようにひろく、かるく。フレンドとつながるメッセージ＆通話アプリ。
        </p>
        <Button asChild size="lg" className="mt-8 rounded-full px-10 shadow-soft">
          <Link to="/auth">はじめる</Link>
        </Button>
        <div className="mt-16 grid w-full gap-4 md:grid-cols-3">
          {items.map((i) => (
            <div key={i.t} className="rounded-3xl bg-card p-6 text-left shadow-soft">
              <i.icon className="h-7 w-7 text-primary" />
              <h2 className="mt-3 font-bold">{i.t}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{i.d}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
