import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Cloud } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/reset-password")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "パスワードの再設定｜そらトーク" },
      { name: "description", content: "そらトークの新しいパスワードを設定します。" },
      { property: "og:title", content: "パスワードの再設定｜そらトーク" },
      { property: "og:description", content: "そらトークの新しいパスワードを設定します。" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ResetPasswordPage,
});

type LinkState = "checking" | "ready" | "recovery";

function ResetPasswordPage() {
  const navigate = useNavigate();
  const [linkState, setLinkState] = useState<LinkState>("checking");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  const mountedRef = useRef(false);
  const authEventVersionRef = useRef(0);

  const checkSession = useCallback(async () => {
    const observedAuthEventVersion = authEventVersionRef.current;
    setLinkState("checking");
    try {
      const { data } = await supabase.auth.getSession();
      if (!mountedRef.current || observedAuthEventVersion !== authEventVersionRef.current) return;
      setLinkState(data.session ? "ready" : "recovery");
    } catch {
      if (!mountedRef.current || observedAuthEventVersion !== authEventVersionRef.current) return;
      setLinkState("recovery");
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      authEventVersionRef.current += 1;
      if (mountedRef.current) setLinkState(session ? "ready" : "recovery");
    });
    void checkSession();
    return () => {
      mountedRef.current = false;
      sub.subscription.unsubscribe();
    };
  }, [checkSession]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (pw.length < 8 || !/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) {
      toast.error("パスワードは8文字以上で、英字と数字の両方を含めてください");
      return;
    }
    if (pw !== pw2) {
      toast.error("2つのパスワードが一致しません");
      return;
    }
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password: pw });
    if (!mountedRef.current) return;
    setBusy(false);
    if (error) {
      toast.error("変更できませんでした。もう一度メールからやり直してください");
      return;
    }
    toast.success("新しいパスワードを設定しました");
    navigate({ to: "/chats", replace: true });
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-sky p-4">
      <div className="w-full max-w-md rounded-3xl bg-card p-8 shadow-soft">
        <div className="mb-6 flex items-center justify-center gap-2 text-2xl font-extrabold text-primary">
          <Cloud /> そらトーク
        </div>
        <h1 className="mb-4 text-center text-lg font-bold">新しいパスワードを設定</h1>
        {linkState === "checking" ? (
          <p className="text-center text-sm text-muted-foreground">
            メールのリンクを確認しています…。このページはパスワード再設定メールのリンクから開いてください。
          </p>
        ) : linkState === "recovery" ? (
          <div className="space-y-4 text-center">
            <p role="alert" className="text-sm text-muted-foreground">
              このリンクは無効か、有効期限が切れている可能性があります。ログイン画面に戻り、パスワードを忘れた方から再設定メールを送ってください。
            </p>
            <Button
              type="button"
              className="w-full rounded-full"
              onClick={() => void checkSession()}
            >
              もう一度確認する
            </Button>
            <a href="/auth" className="text-sm text-primary underline">
              ログイン画面へ戻る
            </a>
          </div>
        ) : (
          <form onSubmit={save} className="space-y-4">
            <div className="space-y-1.5">
              <Label>新しいパスワード（8文字以上・英字と数字）</Label>
              <Input
                type="password"
                required
                autoComplete="new-password"
                value={pw}
                onChange={(e) => setPw(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>もう一度入力</Label>
              <Input
                type="password"
                required
                autoComplete="new-password"
                value={pw2}
                onChange={(e) => setPw2(e.target.value)}
              />
            </div>
            <Button className="w-full rounded-full" disabled={busy}>
              設定する
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
