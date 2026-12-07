import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Users, Plus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { getMe } from "@/lib/data";
import {
  forgetAccount,
  onAccountsChange,
  readAccounts,
  rememberSession,
  renameAccount,
  type SavedAccount,
} from "@/lib/accounts";
import { Button } from "@/components/ui/button";

/** Switches to a saved account. Returns false (and drops it) when its saved sign-in is no longer valid. */
export async function switchToAccount(a: SavedAccount): Promise<boolean> {
  const { error } = await supabase.auth.setSession({
    access_token: a.accessToken,
    refresh_token: a.refreshToken,
  });
  if (error) {
    forgetAccount(a.id);
    return false;
  }
  window.location.assign("/chats");
  return true;
}

export function AccountSwitcher({ userId }: { userId: string }) {
  const qc = useQueryClient();
  const [accounts, setAccounts] = useState<SavedAccount[]>([]);
  const [busy, setBusy] = useState(false);
  const me = useQuery({ queryKey: ["me"], queryFn: getMe });

  useEffect(() => {
    const load = () => setAccounts(readAccounts());
    void supabase.auth.getSession().then(({ data }) => {
      if (data.session) rememberSession(data.session);
      load();
    });
    return onAccountsChange(load);
  }, []);
  useEffect(() => {
    if (me.data) renameAccount(me.data.id, me.data.display_name);
  }, [me.data]);

  async function switchTo(a: SavedAccount) {
    setBusy(true);
    await qc.cancelQueries();
    qc.clear();
    if (!(await switchToAccount(a))) {
      setBusy(false);
      toast.error("このアカウントはもう一度ログインが必要です");
    }
  }

  return (
    <section className="rounded-3xl bg-card p-6 shadow-soft">
      <h2 className="flex items-center gap-2 font-bold">
        <Users className="h-4 w-4" />
        アカウントの切り替え
      </h2>
      <p className="mt-1 text-xs text-muted-foreground">
        この端末に保存したアカウントへ、パスワードなしで切り替えられます。
      </p>
      <ul className="mt-3 divide-y">
        {accounts.map((a) => (
          <li key={a.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 py-2">
            <div className="min-w-0">
              <p className="truncate font-bold">{a.name || a.email || "アカウント"}</p>
              <p className="truncate text-xs text-muted-foreground">{a.email ?? ""}</p>
            </div>
            {a.id === userId ? (
              <span className="shrink-0 rounded-full bg-primary/15 px-2 py-0.5 text-xs text-primary">
                使用中
              </span>
            ) : (
              <div className="flex shrink-0 gap-1">
                <Button size="sm" disabled={busy} onClick={() => switchTo(a)}>
                  切り替える
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => forgetAccount(a.id)}
                >
                  解除
                </Button>
              </div>
            )}
          </li>
        ))}
      </ul>
      <Button asChild variant="outline" className="mt-3 w-full rounded-full">
        <Link to="/auth" search={{ add: true }}>
          <Plus className="h-4 w-4" />
          別のアカウントを追加
        </Link>
      </Button>
    </section>
  );
}
