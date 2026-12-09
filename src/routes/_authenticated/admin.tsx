import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { ShieldCheck, ArrowLeft, KeyRound } from "lucide-react";
import { toast } from "sonner";
import { changeAdminCode, getAdminAccounts, setAccountAdmin } from "@/lib/admin.functions";
import { entryCodeSchema, lastSignInAgo } from "@/lib/admin";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/admin")({
  head: () => ({
    meta: [{ title: "管理画面｜そらトーク" }, { name: "robots", content: "noindex" }],
  }),
  component: AdminPage,
});

function fmtDate(s: string | null) {
  return s ? new Date(s).toLocaleString("ja-JP", { dateStyle: "medium", timeStyle: "short" }) : "—";
}

function ChangeCodeForm({ current }: { current: string | null }) {
  const change = useServerFn(changeAdminCode);
  const qc = useQueryClient();
  const [newCode, setNewCode] = useState("");
  const [changePassword, setChangePassword] = useState("");
  const save = useMutation({
    mutationFn: (v: { newCode: string; changePassword: string }) => change({ data: v }),
    onSuccess: (r) => {
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      toast.success("管理画面を開く番号を変更しました");
      setNewCode("");
      setChangePassword("");
      void qc.invalidateQueries({ queryKey: ["admin-accounts"] });
    },
    onError: () => toast.error("変更できませんでした"),
  });
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const code = entryCodeSchema.safeParse(newCode.normalize("NFKC").trim());
    if (!code.success) {
      toast.error(
        "新しい番号は4〜12桁の数字にしてください（旧フレンドIDと重なる10桁は使えません）",
      );
      return;
    }
    if (!changePassword) {
      toast.error("変更用のパスワードを入力してください");
      return;
    }
    save.mutate({ newCode: code.data, changePassword });
  };
  return (
    <form onSubmit={submit} className="mt-4 rounded-2xl border p-4">
      <h2 className="flex items-center gap-2 font-bold">
        <KeyRound className="h-4 w-4 text-primary" /> 管理画面を開く番号を変更
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        今の番号：<span className="font-mono font-bold text-foreground">{current ?? "—"}</span>
      </p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1">
          <Label htmlFor="new-code">新しい番号</Label>
          <Input
            id="new-code"
            inputMode="numeric"
            maxLength={12}
            autoComplete="off"
            className="font-mono"
            value={newCode}
            onChange={(e) => setNewCode(e.target.value)}
          />
        </div>
        <div className="grid gap-1">
          <Label htmlFor="change-password">変更用のパスワード</Label>
          <Input
            id="change-password"
            type="password"
            autoComplete="off"
            value={changePassword}
            onChange={(e) => setChangePassword(e.target.value)}
          />
        </div>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        番号は4〜12桁の数字です。旧フレンドIDと重なる10桁は使えません。
      </p>
      <Button type="submit" className="mt-3" disabled={save.isPending}>
        {save.isPending ? "変更中…" : "番号を変更する"}
      </Button>
    </form>
  );
}

function AdminPage() {
  const load = useServerFn(getAdminAccounts);
  const { data, isLoading, error } = useQuery({
    queryKey: ["admin-accounts"],
    queryFn: () => load(),
    retry: false,
  });
  const [q, setQ] = useState("");
  const qc = useQueryClient();
  const change = useServerFn(setAccountAdmin);
  const setAdmin = useMutation({
    mutationFn: (v: { userId: string; admin: boolean }) => change({ data: v }),
    onSuccess: (r, v) => {
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      toast.success(v.admin ? "管理者に追加しました" : "管理者から外しました");
      void qc.invalidateQueries({ queryKey: ["admin-accounts"] });
    },
    onError: () => toast.error("変更できませんでした"),
  });
  const all = data?.accounts ?? [];
  const shown = all.filter((a) =>
    `${a.email ?? ""} ${a.displayName} ${a.friendCode ?? ""} ${a.id}`
      .toLowerCase()
      .includes(q.trim().toLowerCase()),
  );

  return (
    <section className="mx-auto max-w-3xl rounded-3xl bg-card p-6 shadow-soft">
      <div className="flex items-center gap-2">
        <Button asChild variant="ghost" size="icon" aria-label="戻る">
          <Link to="/friends">
            <ArrowLeft className="h-5 w-5" />
          </Link>
        </Button>
        <h1 className="flex items-center gap-2 text-lg font-bold">
          <ShieldCheck className="h-5 w-5 text-primary" /> 管理画面
        </h1>
      </div>
      {isLoading && <p className="mt-4 text-sm text-muted-foreground">読み込み中…</p>}
      {error && (
        <p className="mt-4 text-sm text-destructive">
          読み込めませんでした。もう一度お試しください。
        </p>
      )}
      {data && !data.allowed && (
        <p className="mt-4 text-sm text-muted-foreground">この画面を見る権限がありません。</p>
      )}
      {data?.allowed && (
        <>
          <p className="mt-3 text-sm text-muted-foreground">
            登録されているアカウント：{all.length}
            件（パスワードは表示されません）。「管理者にする」を押すと、その人もこの画面を見られるようになります。
          </p>
          <ChangeCodeForm current={data.entryCode} />
          <Input
            className="mt-3"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="メール・名前・フレンド番号・IDで検索"
            aria-label="アカウントを検索"
          />
          <ul className="mt-3 divide-y">
            {shown.map((a) => (
              <li
                key={a.id}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-2 py-3"
              >
                <div className="min-w-0">
                  <p className="flex items-center gap-2 font-bold">
                    <span className="truncate">{a.displayName}</span>
                    {a.isAdmin && (
                      <span className="shrink-0 rounded-full bg-primary/15 px-2 py-0.5 text-xs text-primary">
                        管理者
                      </span>
                    )}
                  </p>
                  <p className="truncate text-sm">{a.email ?? "（メールなし）"}</p>
                  <p className="text-xs text-muted-foreground">
                    フレンド番号{" "}
                    <span className="font-mono font-bold text-foreground">
                      {a.friendCode ?? "—"}
                    </span>
                  </p>
                  <p className="break-all text-xs text-muted-foreground">
                    ID <span className="font-mono text-foreground">{a.id}</span>
                  </p>
                </div>
                <div className="shrink-0 text-right text-xs text-muted-foreground">
                  <p>登録 {fmtDate(a.createdAt)}</p>
                  <p>
                    最終ログイン{" "}
                    <span className="font-bold text-foreground">
                      {lastSignInAgo(a.lastSignInAt)}
                    </span>
                  </p>
                  {a.lastSignInAt && <p>{fmtDate(a.lastSignInAt)}</p>}
                </div>
                <div className="col-span-2">
                  <Button
                    size="sm"
                    variant={a.isAdmin ? "outline" : "secondary"}
                    disabled={setAdmin.isPending}
                    onClick={() => setAdmin.mutate({ userId: a.id, admin: !a.isAdmin })}
                  >
                    {a.isAdmin ? "管理者から外す" : "管理者にする"}
                  </Button>
                </div>
              </li>
            ))}
            {shown.length === 0 && (
              <li className="py-3 text-sm text-muted-foreground">該当するアカウントはありません</li>
            )}
          </ul>
        </>
      )}
    </section>
  );
}
