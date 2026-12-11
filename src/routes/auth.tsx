import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Cloud } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable/index";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { useResumeSession } from "@/hooks/use-resume-session";
import { authEmailErrorMessage, isAuthEmailRateLimited } from "@/lib/auth-email";
import { useAppI18n } from "@/lib/app-i18n";

export const Route = createFileRoute("/auth")({
  validateSearch: (
    s: Record<string, unknown>,
  ): { add?: boolean; reason?: "expired" | "signed_out" } => ({
    ...(s["add"] ? { add: true } : {}),
    ...(s["reason"] === "expired" || s["reason"] === "signed_out" ? { reason: s["reason"] } : {}),
  }),
  head: () => ({
    meta: [
      { title: "ログイン・新規登録｜そらトーク" },
      { name: "description", content: "そらトークにログイン、または新規登録します。" },
      { property: "og:title", content: "ログイン｜そらトーク" },
      { property: "og:description", content: "そらトークにログイン、または新規登録します。" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const { add, reason } = Route.useSearch();
  const { t } = useAppI18n();
  const checking = useResumeSession(!!add);
  const navigate = useNavigate();
  // Adding a second account: reload so nothing from the previous account stays on screen.
  const enter = () => {
    if (add) window.location.assign("/chats");
    else void navigate({ to: "/chats" });
  };
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [code, setCode] = useState("");
  const [forgot, setForgot] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setTimeout(() => setResendCooldown((seconds) => seconds - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [resendCooldown]);

  async function sendReset(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    setBusy(false);
    if (error) {
      toast.error(authEmailErrorMessage(error.status, error.message));
      return;
    }
    setResetSent(true);
  }

  async function signUp(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
      toast.error("パスワードは8文字以上で、英字と数字の両方を含めてください");
      return;
    }
    if (name.trim().length > 30) {
      toast.error("名前は30文字以内にしてください");
      return;
    }
    setBusy(true);
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: { emailRedirectTo: `${window.location.origin}/chats`, data: { display_name: name } },
    });
    setBusy(false);
    if (error) {
      toast.error(
        isAuthEmailRateLimited(error.status, error.message)
          ? authEmailErrorMessage(error.status, error.message)
          : error.message,
      );
      return;
    }
    setVerifying(true);
    toast.success("確認メールの送信を依頼しました");
  }

  async function resendSignupEmail() {
    if (resending || resendCooldown > 0) return;
    setResending(true);
    try {
      const { error } = await supabase.auth.resend({ type: "signup", email });
      if (error) {
        if (isAuthEmailRateLimited(error.status, error.message)) setResendCooldown(60);
        toast.error(authEmailErrorMessage(error.status, error.message));
        return;
      }
      setResendCooldown(60);
      toast.success("再送を依頼しました。届くまで数分かかる場合があります");
    } catch {
      toast.error("再送できませんでした。通信を確認してからお試しください");
    } finally {
      setResending(false);
    }
  }

  async function signIn(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (error) {
      if (error.message.toLowerCase().includes("confirm")) {
        setVerifying(true);
        toast("確認メールの配信を待つか、届かない場合は確認画面から再送してください");
        return;
      }
      toast.error("メールアドレスかパスワードが違います");
      return;
    }
    enter();
  }

  async function google() {
    setBusy(true);
    const r = await lovable.auth.signInWithOAuth("google", {
      redirect_uri: window.location.origin,
    });
    if (r.error) {
      setBusy(false);
      toast.error("Googleでログインできませんでした");
      return;
    }
    if (r.redirected) return;
    enter();
  }

  async function verify() {
    setBusy(true);
    const { error } = await supabase.auth.verifyOtp({ email, token: code, type: "signup" });
    setBusy(false);
    if (error) {
      toast.error("コードが正しくないか、期限切れです");
      return;
    }
    enter();
  }

  if (checking)
    return (
      <div
        role="status"
        className="flex min-h-screen items-center justify-center bg-sky text-muted-foreground"
      >
        {t("openApp")}
      </div>
    );
  return (
    <div className="flex min-h-screen items-center justify-center bg-sky p-4">
      <div className="w-full max-w-md rounded-3xl bg-card p-8 shadow-soft">
        <div className="mb-6 flex items-center justify-center gap-2 text-2xl font-extrabold text-primary">
          <Cloud /> そらトーク
        </div>
        {reason && (
          <p
            role="alert"
            className="mb-4 rounded-2xl bg-amber-50 p-3 text-center text-sm text-amber-900"
          >
            {reason === "expired" ? t("loginExpired") : t("signedOut")}
          </p>
        )}
        {add && (
          <p className="mb-4 rounded-2xl bg-muted p-3 text-center text-sm">
            追加するアカウントでログインしてください。今のアカウントは保存されたままです。
            <Link to="/settings" className="ml-1 text-primary underline">
              {t("back")}
            </Link>
          </p>
        )}
        {forgot ? (
          <div className="space-y-4">
            <h1 className="text-center text-lg font-bold">{t("forgotPassword")}</h1>
            {resetSent ? (
              <p className="text-center text-sm text-muted-foreground">
                {email}{" "}
                にパスワード再設定メールの送信を依頼しました。届くまで数分かかる場合があります。迷惑メールも確認し、メール内のリンクを開いてください。
              </p>
            ) : (
              <form onSubmit={sendReset} className="space-y-4">
                <p className="text-sm text-muted-foreground">
                  登録したメールアドレスを入力すると、パスワード再設定用のリンクが届きます。
                </p>
                <Field label="メールアドレス">
                  <Input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </Field>
                <Button className="w-full rounded-full" disabled={busy}>
                  {t("sendResetEmail")}
                </Button>
              </form>
            )}
            <Button
              variant="ghost"
              className="w-full"
              onClick={() => {
                setForgot(false);
                setResetSent(false);
              }}
            >
              {t("returnToLogin")}
            </Button>
          </div>
        ) : verifying ? (
          <div className="space-y-4 text-center">
            <h1 className="text-lg font-bold">{t("checkEmail")}</h1>
            <p className="text-sm text-muted-foreground">
              {email}{" "}
              に届いた確認コードを入力するか、メール内のリンクを開いてください。届くまで数分かかる場合があります。迷惑メールもご確認ください。
            </p>
            <div className="flex justify-center">
              <InputOTP maxLength={8} value={code} onChange={setCode}>
                <InputOTPGroup>
                  {Array.from({ length: 8 }).map((_, i) => (
                    <InputOTPSlot key={i} index={i} />
                  ))}
                </InputOTPGroup>
              </InputOTP>
            </div>
            <Button
              className="w-full rounded-full"
              disabled={busy || code.length < 6}
              onClick={verify}
            >
              {t("verify")}
            </Button>
            <Button
              variant="ghost"
              className="w-full"
              disabled={resending || resendCooldown > 0}
              onClick={resendSignupEmail}
            >
              {resending
                ? "Sending…"
                : resendCooldown > 0
                  ? `Resend in ${resendCooldown}s`
                  : t("resendCode")}
            </Button>
          </div>
        ) : (
          <>
            <button
              type="button"
              onClick={google}
              disabled={busy}
              className="mb-4 flex h-10 w-full items-center justify-center gap-2.5 rounded-full border border-[#747775] bg-[#FFFFFF] px-3 text-sm font-medium text-[#1F1F1F] disabled:opacity-60"
            >
              <svg
                aria-hidden="true"
                width="18"
                height="18"
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
              >
                <path
                  fill="#4285F4"
                  d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                />
              </svg>
              {t("googleContinue")}
            </button>
            <div className="mb-2 text-center text-xs text-muted-foreground">{t("or")}</div>
            <Tabs defaultValue="login">
              <TabsList className="grid w-full grid-cols-2 rounded-full">
                <TabsTrigger value="login" className="rounded-full">
                  {t("login")}
                </TabsTrigger>
                <TabsTrigger value="signup" className="rounded-full">
                  {t("signUp")}
                </TabsTrigger>
              </TabsList>
              <TabsContent value="login">
                <form onSubmit={signIn} className="mt-4 space-y-4">
                  <Field label="メールアドレス">
                    <Input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </Field>
                  <Field label="パスワード">
                    <Input
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                  </Field>
                  <Button className="w-full rounded-full" disabled={busy}>
                    {t("login")}
                  </Button>
                  <button
                    type="button"
                    className="w-full text-center text-sm text-primary underline-offset-4 hover:underline"
                    onClick={() => setForgot(true)}
                  >
                    {t("forgotPassword")}
                  </button>
                </form>
              </TabsContent>
              <TabsContent value="signup">
                <form onSubmit={signUp} className="mt-4 space-y-4">
                  <Field label={t("displayName")}>
                    <Input
                      required
                      maxLength={30}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                    />
                  </Field>
                  <Field label="メールアドレス">
                    <Input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </Field>
                  <Field label={t("passwordRequirements")}>
                    <Input
                      type="password"
                      required
                      minLength={8}
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                  </Field>
                  <Button className="w-full rounded-full" disabled={busy}>
                    {t("receiveVerificationCode")}
                  </Button>
                </form>
              </TabsContent>
            </Tabs>
          </>
        )}
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      {children}
    </div>
  );
}
