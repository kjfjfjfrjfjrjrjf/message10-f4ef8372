import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { FileArchive, LogOut, KeyRound, Trash2 } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { deleteMyAccount } from "@/lib/account.functions";
import { DELETE_CONFIRM_WORD } from "@/lib/account";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { supabase } from "@/integrations/supabase/client";
import { NotificationSettingsPanel } from "@/components/NotificationSettings";
import { NotificationHistoryPanel } from "@/components/NotificationHistoryPanel";
import { disablePush } from "@/lib/push-client";
import { SessionManagementPanel } from "@/components/SessionManagementPanel";
import { ThemeToggle } from "@/components/ThemeToggle";
import { AccountSwitcher } from "@/components/AccountSwitcher";
import { AppVersion } from "@/components/AppVersion";
import { ChatDisplaySetting } from "@/components/ChatDisplaySetting";
import { ExperienceSettings } from "@/components/ExperienceSettings";
import { PhotoUploadSettings } from "@/components/PhotoUploadSettings";
import { EncryptedBackupPanel } from "@/components/EncryptedBackupPanel";
import { reopenFirstRunGuide } from "@/lib/first-run-guide";
import { switchToAccount } from "@/lib/account-switcher";
import { forgetAccount, readAccounts } from "@/lib/accounts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAppI18n } from "@/lib/app-i18n";

export const Route = createFileRoute("/_authenticated/settings")({
  head: () => ({
    meta: [
      { title: "設定｜そらトーク" },
      { name: "description", content: "通知・表示・アカウントの設定" },
      { property: "og:title", content: "設定｜そらトーク" },
      { property: "og:description", content: "通知・表示・アカウントの設定" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SettingsPage,
});

function SettingsPage() {
  const { userId } = Route.useRouteContext();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [current, setCurrent] = useState("");
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const { t } = useAppI18n();

  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    if (pw.length < 8 || !/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) {
      toast.error(t("passwordRequirements"));
      return;
    }
    setBusy(true);
    const { error } = await supabase.auth.updateUser({
      password: pw,
      current_password: current,
    } as { password: string });
    setBusy(false);
    if (error) {
      toast.error("変更できませんでした。今のパスワードを確認してください");
      return;
    }
    setCurrent("");
    setPw("");
    toast.success(t("changePassword"));
  }
  const removeAccount = useServerFn(deleteMyAccount);
  const [confirm, setConfirm] = useState("");
  const [deleting, setDeleting] = useState(false);
  async function deleteAccount() {
    setDeleting(true);
    const r = await removeAccount({ data: { confirm: DELETE_CONFIRM_WORD } }).catch(
      (): { ok: false; error: string } => ({ ok: false, error: "削除できませんでした" }),
    );
    if (!r.ok) {
      setDeleting(false);
      toast.error(r.error);
      return;
    }
    await qc.cancelQueries();
    qc.clear();
    await disablePush().catch(() => {});
    await supabase.auth.signOut({ scope: "local" });
    forgetAccount(userId);
    for (const next of readAccounts()) {
      if (await switchToAccount(next)) return;
    }
    window.location.assign("/auth");
  }
  async function signOut() {
    await qc.cancelQueries();
    qc.clear();
    await disablePush().catch(() => {});
    await supabase.auth.signOut({ scope: "local" });
    forgetAccount(userId);
    // Another account saved on this device takes over; otherwise back to the sign-in page.
    for (const next of readAccounts()) {
      if (await switchToAccount(next)) return;
    }
    navigate({ to: "/auth", replace: true });
  }
  async function signOutAllDevices() {
    await qc.cancelQueries();
    qc.clear();
    await disablePush().catch(() => {});
    forgetAccount(userId);
    navigate({ to: "/auth", replace: true });
  }

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <section className="rounded-3xl bg-card p-6 shadow-soft">
        <h1 className="mb-4 text-lg font-bold">{t("settingsNotifications")}</h1>
        <NotificationSettingsPanel userId={userId} />
      </section>
      <NotificationHistoryPanel userId={userId} />
      <section className="rounded-3xl bg-card p-6 shadow-soft">
        <h2 className="flex items-center gap-2 font-bold">
          <FileArchive className="h-5 w-5 text-primary" /> {t("attachments")}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          写真・動画・音声・ZIP・その他のファイルを、専用ページで確認できます。
        </p>
        <Link
          to="/attachments"
          className="mt-4 flex items-center justify-center rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground hover:opacity-90"
        >
          {t("openAttachmentList")}
        </Link>
      </section>
      <SessionManagementPanel onSignOutAll={signOutAllDevices} />
      <section className="flex items-center justify-between rounded-3xl bg-card p-6 shadow-soft">
        <h2 className="font-bold">{t("appearance")}</h2>
        <ThemeToggle />
      </section>
      <ChatDisplaySetting />
      <ExperienceSettings />
      <PhotoUploadSettings userId={userId} />
      <EncryptedBackupPanel userId={userId} />
      <section className="rounded-3xl bg-card p-6 shadow-soft">
        <h2 className="font-bold">{t("firstRunGuide")}</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          アプリの主な操作をもう一度確認できます。
        </p>
        <Button className="mt-3" variant="outline" onClick={reopenFirstRunGuide}>
          {t("viewGuide")}
        </Button>
      </section>
      <AppVersion />
      <section className="rounded-3xl bg-card p-6 shadow-soft">
        <h2 className="flex items-center gap-2 font-bold">
          <KeyRound className="h-4 w-4" />
          {t("changePassword")}
        </h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Googleでログインしている場合は不要です。
        </p>
        <form onSubmit={changePassword} className="mt-3 space-y-2">
          <Input
            type="password"
            placeholder={t("currentPassword")}
            autoComplete="current-password"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
          />
          <Input
            type="password"
            placeholder={t("newPassword")}
            autoComplete="new-password"
            value={pw}
            onChange={(e) => setPw(e.target.value)}
          />
          <Button disabled={busy || !pw} className="w-full rounded-full">
            {t("change")}
          </Button>
        </form>
      </section>
      <AccountSwitcher userId={userId} />
      <Button variant="outline" className="w-full rounded-full" onClick={signOut}>
        <LogOut className="h-4 w-4" />
        {t("logout")}
      </Button>
      <section className="rounded-3xl border border-destructive/40 bg-card p-6 shadow-soft">
        <h2 className="flex items-center gap-2 font-bold text-destructive">
          <Trash2 className="h-4 w-4" />
          {t("deleteAccount")}
        </h2>
        <p className="mt-1 text-xs text-muted-foreground">
          メッセージ・フレンド・送ったファイルなど、このアカウントのデータがすべて消えます。元に戻すことはできません。
        </p>
        <AlertDialog onOpenChange={() => setConfirm("")}>
          <AlertDialogTrigger asChild>
            <Button variant="destructive" className="mt-3 w-full rounded-full">
              アカウントを完全に削除する
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t("confirmDelete")}</AlertDialogTitle>
              <AlertDialogDescription>
                このアカウントとすべてのデータが消え、元に戻せません。続けるには下の欄に「
                {DELETE_CONFIRM_WORD}」と入力してください。
              </AlertDialogDescription>
            </AlertDialogHeader>
            <Input
              aria-label="確認の入力"
              placeholder={DELETE_CONFIRM_WORD}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
            <AlertDialogFooter>
              <AlertDialogCancel disabled={deleting}>やめる</AlertDialogCancel>
              <Button
                variant="destructive"
                disabled={deleting || confirm.trim() !== DELETE_CONFIRM_WORD}
                onClick={deleteAccount}
              >
                {deleting ? "削除中…" : "完全に削除する"}
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </section>
    </div>
  );
}
