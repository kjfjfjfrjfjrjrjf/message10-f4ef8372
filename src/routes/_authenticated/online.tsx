import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { MessageCircle } from "lucide-react";
import { getMe, getFriends, getFriendsLastSignIn } from "@/lib/data";
import { lastSignInAgo } from "@/lib/admin";
import { useOnlineIds } from "@/lib/presence";
import { UserAvatar, OnlineDot } from "@/components/UserAvatar";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/online")({
  head: () => ({ meta: [{ title: "オンライン一覧｜そらトーク" }, { name: "description", content: "いまオンラインのフレンド" }, { property: "og:title", content: "オンライン一覧｜そらトーク" }, { property: "og:description", content: "いまオンラインのフレンド" }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: OnlinePage,
});

function OnlinePage() {
  const me = useQuery({ queryKey: ["me"], queryFn: getMe });
  const friends = useQuery({ queryKey: ["friends"], queryFn: () => getFriends(me.data!.id), enabled: !!me.data });
  const lastSignIn = useQuery({ queryKey: ["friends", "last-sign-in"], queryFn: getFriendsLastSignIn, enabled: !!me.data, refetchInterval: 60_000 });
  const ids = useOnlineIds();
  const all = friends.data ?? [];
  const on = all.filter((f) => ids.has(f.id));
  const off = all.filter((f) => !ids.has(f.id));
  return (
    <section className="mx-auto max-w-xl rounded-3xl bg-card p-6 shadow-soft">
      <h1 className="flex items-center gap-2 text-lg font-bold"><OnlineDot /> オンライン（{on.length}）</h1>
      {on.length === 0 && <p className="mt-2 text-sm text-muted-foreground">いまオンラインのフレンドはいません</p>}
      <ul className="mt-2 space-y-1">
        {on.map((f) => (
          <li key={f.id} className="flex items-center gap-3 rounded-2xl p-2 hover:bg-muted">
            <UserAvatar userId={f.id} name={f.display_name} path={f.avatar_path} />
            <span className="mr-auto flex items-center gap-1.5 font-bold">{f.display_name}<OnlineDot /></span>
            <Button asChild size="icon" variant="ghost" aria-label={`${f.display_name}さんとトーク`}>
              <Link to="/chats" search={{ with: f.id }}><MessageCircle className="h-4 w-4" /></Link>
            </Button>
          </li>
        ))}
      </ul>
      <h2 className="mt-6 text-sm font-bold text-muted-foreground">オフライン（{off.length}）</h2>
      <ul className="mt-2 space-y-1">
        {off.map((f) => (
          <li key={f.id} className="flex items-center gap-3 rounded-2xl p-2 opacity-70">
            <UserAvatar name={f.display_name} path={f.avatar_path} className="h-9 w-9" />
            <span className="min-w-0">
              <span className="block truncate font-bold">{f.display_name}</span>
              {lastSignIn.data && f.id in lastSignIn.data && <span className="block truncate text-xs text-muted-foreground">最終ログイン {lastSignInAgo(lastSignIn.data[f.id] ?? null)}</span>}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
