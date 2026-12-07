import { useCallback, useEffect, useState } from "react";
import { LogOut, MonitorSmartphone, RefreshCw, ShieldCheck } from "lucide-react";
import { detectDeviceKind } from "@/lib/release-notes";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";

type SessionInfo = {
  email: string;
  provider: string;
  lastSignInAt: string | null;
  expiresAt: number | null;
};

const deviceLabels = {
  ipad: "iPad",
  iphone: "iPhone",
  android: "Android",
  desktop: "デスクトップ",
} as const;

function formatDate(value: string | number | null) {
  if (!value) return "—";
  const date = new Date(typeof value === "number" ? value * 1000 : value);
  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleString("ja-JP", { dateStyle: "medium", timeStyle: "short" });
}

export function SessionManagementPanel({ onSignOutAll }: { onSignOutAll: () => Promise<void> }) {
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [signingOutAll, setSigningOutAll] = useState(false);
  const [error, setError] = useState("");
  const device =
    typeof navigator === "undefined"
      ? "desktop"
      : detectDeviceKind(navigator.userAgent, navigator.maxTouchPoints);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error: sessionError } = await supabase.auth.getSession();
    if (sessionError || !data.session) {
      setSession(null);
      setError("ログイン状態を取得できませんでした");
      setLoading(false);
      return;
    }
    setError("");
    setSession({
      email: data.session.user.email ?? "メールアドレス未設定",
      provider: String(data.session.user.app_metadata?.["provider"] ?? "メール/パスワード"),
      lastSignInAt: data.session.user.last_sign_in_at ?? null,
      expiresAt: data.session.expires_at ?? null,
    });
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    const loadWhenActive = async () => {
      if (!active) return;
      await load();
    };
    void loadWhenActive();
    const { data: listener } = supabase.auth.onAuthStateChange(() => {
      void loadWhenActive();
    });
    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [load]);

  async function signOutAll() {
    if (
      !window.confirm(
        "このアカウントをすべての端末からログアウトしますか？他の端末でも再ログインが必要になります。",
      )
    )
      return;
    setSigningOutAll(true);
    setError("");
    try {
      const { error: signOutError } = await supabase.auth.signOut({ scope: "global" });
      if (signOutError) throw signOutError;
      await onSignOutAll();
    } catch {
      setSigningOutAll(false);
      setError("全端末からログアウトできませんでした。通信状態を確認して再試行してください。");
    }
  }

  return (
    <section className="rounded-3xl bg-card p-6 shadow-soft" aria-labelledby="session-heading">
      <div className="flex items-center gap-2">
        <ShieldCheck className="h-4 w-4 text-primary" />
        <h2 id="session-heading" className="font-bold">
          ログイン・セッション管理
        </h2>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        現在の端末のログイン状態と、全端末のログアウトを管理します。
      </p>
      {loading ? (
        <p className="mt-4 text-sm text-muted-foreground">ログイン状態を確認中…</p>
      ) : session ? (
        <dl className="mt-4 grid gap-3 rounded-2xl bg-muted/50 p-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs text-muted-foreground">状態</dt>
            <dd className="mt-1 flex items-center gap-1.5 font-bold text-primary">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              ログイン中
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">この端末</dt>
            <dd className="mt-1 flex items-center gap-1.5 font-bold">
              <MonitorSmartphone className="h-4 w-4" />
              {deviceLabels[device]}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">アカウント</dt>
            <dd className="mt-1 truncate font-bold">{session.email}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">ログイン方法</dt>
            <dd className="mt-1 font-bold">{session.provider}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">最終ログイン</dt>
            <dd className="mt-1 font-bold">{formatDate(session.lastSignInAt)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">セッション更新予定</dt>
            <dd className="mt-1 font-bold">{formatDate(session.expiresAt)}</dd>
          </div>
        </dl>
      ) : (
        <p className="mt-4 text-sm text-muted-foreground">現在のログイン情報を確認できません。</p>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        <Button
          type="button"
          variant="outline"
          className="rounded-full"
          disabled={loading || signingOutAll}
          onClick={() => void load()}
        >
          <RefreshCw className="h-4 w-4" />
          セッションを再確認
        </Button>
        <Button
          type="button"
          variant="destructive"
          className="rounded-full"
          disabled={loading || signingOutAll || !session}
          onClick={() => void signOutAll()}
        >
          <LogOut className="h-4 w-4" />
          {signingOutAll ? "全端末からログアウト中…" : "全端末からログアウト"}
        </Button>
      </div>
    </section>
  );
}
