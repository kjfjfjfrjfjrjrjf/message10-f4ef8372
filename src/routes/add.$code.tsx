import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Cloud } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { notifyEvent } from "@/lib/notify.functions";
import { isFriendCode } from "@/lib/friend-add";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/add/$code")({
  head: () => ({
    meta: [
      { title: "フレンド追加｜そらトーク" },
      { name: "description", content: "QRコードからそらトークのフレンド申請を送ります。" },
      { property: "og:title", content: "そらトークでフレンドになろう" },
      { property: "og:description", content: "QRコードからそらトークのフレンド申請を送ります。" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AddFriendPage,
});

type AuthState = "checking" | "signed-out" | "signed-in";

function formatFriendCode(code: string) {
  return code.length === 15
    ? `${code.slice(0, 5)}-${code.slice(5, 10)}-${code.slice(10)}`
    : `${code.slice(0, 3)}-${code.slice(3, 6)}-${code.slice(6)}`;
}

function AddFriendPage() {
  const { code } = Route.useParams();
  const navigate = useNavigate();
  const clean = code.normalize("NFKC").replace(/\D/g, "");
  const validCode = isFriendCode(clean);
  const [authState, setAuthState] = useState<AuthState>("checking");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  useEffect(() => {
    if (!validCode) return;
    let active = true;
    let authEventSeen = false;
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      authEventSeen = true;
      if (active) setAuthState(session?.user ? "signed-in" : "signed-out");
    });
    void supabase.auth
      .getUser()
      .then(({ data: userData }) => {
        if (active && !authEventSeen) setAuthState(userData.user ? "signed-in" : "signed-out");
      })
      .catch(() => {
        if (active && !authEventSeen) setAuthState("signed-out");
      });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, [validCode]);

  async function sendRequest() {
    if (sending || authState !== "signed-in" || !validCode) return;
    setSending(true);
    setSendError(null);
    let data: string | null = null;
    let error: { message: string } | null = null;
    try {
      const result = await supabase.rpc("send_friend_request", { code: clean });
      data = result.data;
      error = result.error;
    } catch {
      error = { message: "申請を送れませんでした。時間をおいて、もう一度お試しください。" };
    }
    setSending(false);
    if (error) {
      setSendError(error.message);
      toast.error(error.message);
      return;
    }
    if (data === "notfound" || data === "invalid") {
      setSendError("そのコードのユーザーは見つかりません");
      return;
    }
    toast.success(data === "accepted" ? "フレンドになりました！" : "フレンド申請を送りました");
    if (data === "sent") notifyEvent({ data: { kind: "friend_request" } }).catch(() => {});
    navigate({ to: "/friends", replace: true });
  }

  let content;
  if (!validCode) {
    content = <p role="alert">QRコードが正しくありません</p>;
  } else if (authState === "checking") {
    content = <p role="status">ログイン状態を確認しています…</p>;
  } else if (authState === "signed-out") {
    content = (
      <div className="space-y-4">
        <p>友だち申請を送るには、まずログインしてください。</p>
        <p className="text-sm text-muted-foreground">
          この画面を開いたまま別タブでログインすると、戻ったときに相手を確認できます。申請は確認後に送信されます。
        </p>
        <Button asChild className="w-full rounded-full">
          <a href="/auth" target="_blank" rel="noreferrer">
            ログインする
          </a>
        </Button>
      </div>
    );
  } else {
    content = (
      <div className="space-y-4">
        <div className="rounded-2xl bg-muted p-4">
          <p className="text-sm text-muted-foreground">申請先のフレンドID</p>
          <p className="text-lg font-bold" data-testid="invite-recipient-code">
            {formatFriendCode(clean)}
          </p>
          <p className="mt-2 text-sm">このIDの相手に友だち申請を送ります。</p>
        </div>
        {sendError && <p role="alert">{sendError}</p>}
        <Button className="w-full rounded-full" disabled={sending} onClick={sendRequest}>
          {sending ? "申請を送っています…" : "友だち申請を送る"}
        </Button>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-sky p-4">
      <div className="w-full max-w-md rounded-3xl bg-card p-8 text-center shadow-soft">
        <div className="mb-5 flex items-center justify-center gap-2 text-xl font-extrabold text-primary">
          <Cloud /> そらトーク
        </div>
        {content}
      </div>
    </div>
  );
}
