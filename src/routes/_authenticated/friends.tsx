import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { toast } from "sonner";
import {
  Copy,
  Check,
  X,
  UserPlus,
  Camera,
  Ban,
  UserMinus,
  MoreVertical,
  QrCode,
  Bell,
  BellOff,
  ClipboardPaste,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { useServerFn } from "@tanstack/react-start";
import { notifyEvent } from "@/lib/notify.functions";
import { checkAdminCode } from "@/lib/admin.functions";
import { supabase } from "@/integrations/supabase/client";
import {
  getMe,
  getFriends,
  getProfiles,
  checkImage,
  PROFILE_IMAGE_MAX_MB,
  getMutes,
  setMuted,
  getFriendsLastSignIn,
  type Profile,
} from "@/lib/data";
import { lastSignInAgo } from "@/lib/admin";
import { useOnlineIds } from "@/lib/presence";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { UserAvatar } from "@/components/UserAvatar";
import { FriendQrScanner } from "@/components/FriendQrScanner";
import {
  isFriendCode,
  normalizeFriendCodeInput,
  parseFriendCodeFromQr,
  parseFriendCodeInput,
} from "@/lib/friend-add";
import { shrinkPhoto, uploadStorageFile } from "@/lib/chat-media";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export const Route = createFileRoute("/_authenticated/friends")({
  head: () => ({
    meta: [
      { title: "フレンド｜そらトーク" },
      { name: "description", content: "フレンド申請と管理" },
      { property: "og:title", content: "フレンド｜そらトーク" },
      { property: "og:description", content: "フレンド申請と管理" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: FriendsPage,
});

function fmt(c: string) {
  return c.length === 15
    ? `${c.slice(0, 5)}-${c.slice(5, 10)}-${c.slice(10)}`
    : `${c.slice(0, 3)}-${c.slice(3, 6)}-${c.slice(6)}`;
}

function FriendsPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const checkCode = useServerFn(checkAdminCode);
  const me = useQuery({ queryKey: ["me"], queryFn: getMe });
  const friends = useQuery({
    queryKey: ["friends"],
    queryFn: () => getFriends(me.data!.id),
    enabled: !!me.data,
  });
  const blocked = useQuery({
    queryKey: ["blocks"],
    enabled: !!me.data,
    queryFn: async () => {
      const { data } = await supabase.from("blocks").select("id, blocked_id");
      const ps = await getProfiles((data ?? []).map((b) => b.blocked_id));
      const by = new Map(ps.map((p) => [p.id, p]));
      return (data ?? []).map((b) => ({ ...b, other: by.get(b.blocked_id) }));
    },
  });
  const requests = useQuery({
    queryKey: ["requests"],
    enabled: !!me.data,
    queryFn: async () => {
      const { data } = await supabase
        .from("friend_requests")
        .select("id, sender_id, receiver_id")
        .eq("status", "pending")
        .or(`sender_id.eq.${me.data!.id},receiver_id.eq.${me.data!.id}`);
      const rows = data ?? [];
      const ps = await getProfiles(
        rows.map((r) => (r.sender_id === me.data!.id ? r.receiver_id : r.sender_id)),
      );
      const by = new Map(ps.map((p) => [p.id, p]));
      return rows.map((r) => ({
        ...r,
        incoming: r.receiver_id === me.data!.id,
        other: by.get(r.sender_id === me.data!.id ? r.receiver_id : r.sender_id),
      }));
    },
  });
  const mutes = useQuery({ queryKey: ["mutes"], queryFn: getMutes });
  const lastSignIn = useQuery({
    queryKey: ["friends", "last-sign-in"],
    queryFn: getFriendsLastSignIn,
    enabled: !!me.data,
    refetchInterval: 60_000,
  });
  const onlineIds = useOnlineIds();
  const [showQr, setShowQr] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  const [code, setCode] = useState("");
  const [name, setName] = useState<string | null>(null);
  const [avatarProgress, setAvatarProgress] = useState<number | null>(null);
  const [avatarStage, setAvatarStage] = useState<"optimizing" | "uploading" | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const codeInputRef = useRef<HTMLInputElement>(null);

  const refresh = () =>
    ["requests", "friends", "blocks"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));

  async function pasteFriendCode() {
    try {
      if (!navigator.clipboard?.readText) throw new Error("clipboard unavailable");
      const text = await navigator.clipboard.readText();
      const pastedCode = parseFriendCodeInput(text, window.location.origin);
      if (!pastedCode || !isFriendCode(pastedCode)) {
        toast.error("貼り付けた内容から10桁または15桁のフレンドIDを読み取れません");
        return;
      }
      setCode(pastedCode);
      toast.success("フレンドIDを貼り付けました");
    } catch {
      codeInputRef.current?.focus();
      toast.error("読み取りできません。入力欄を長押しして「ペースト」を選んでください");
    }
  }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const clean = normalizeFriendCodeInput(code);
    if (!isFriendCode(clean)) {
      // A non-friend-code number may be the one that opens the admin screen; the server knows it and the screen still checks the admin role.
      const match = clean
        ? await checkCode({ data: { code: clean } })
            .then((r) => r.match)
            .catch(() => false)
        : false;
      if (match) {
        setCode("");
        navigate({ to: "/admin" });
        return;
      }
      toast.error("フレンドIDは15桁です。以前の10桁IDも使えます");
      return;
    }
    const { data, error } = await supabase.rpc("send_friend_request", { code: clean });
    if (error) {
      toast.error(error.message);
      return;
    }
    if (data === "notfound" || data === "invalid") {
      toast.error("そのコードのユーザーは見つかりません");
      return;
    }
    toast.success(data === "accepted" ? "フレンドになりました！" : "フレンド申請を送りました");
    if (data === "sent") notifyEvent({ data: { kind: "friend_request" } }).catch(() => {});
    setCode("");
    refresh();
  }
  async function respond(id: string, status: "accepted" | "rejected") {
    const { error } = await supabase.from("friend_requests").update({ status }).eq("id", id);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(status === "accepted" ? "承認しました" : "拒否しました");
    refresh();
  }
  async function cancel(id: string) {
    await supabase.from("friend_requests").delete().eq("id", id);
    refresh();
  }
  async function removeRelation(otherId: string) {
    const myId = me.data!.id;
    await supabase
      .from("friend_requests")
      .delete()
      .or(
        `and(sender_id.eq.${myId},receiver_id.eq.${otherId}),and(sender_id.eq.${otherId},receiver_id.eq.${myId})`,
      );
  }
  async function unfriend(f: Profile) {
    if (!confirm(`${f.display_name}さんとのフレンドを解除しますか？`)) return;
    await removeRelation(f.id);
    toast("フレンドを解除しました");
    refresh();
  }
  async function block(f: Profile) {
    if (
      !confirm(
        `${f.display_name}さんをブロックしますか？メッセージや通話、申請が届かなくなります。`,
      )
    )
      return;
    const { error } = await supabase
      .from("blocks")
      .insert({ blocker_id: me.data!.id, blocked_id: f.id });
    if (error) {
      toast.error("ブロックできませんでした");
      return;
    }
    await removeRelation(f.id);
    toast("ブロックしました");
    refresh();
  }
  async function toggleMute(f: Profile, muted: boolean) {
    try {
      await setMuted(me.data!.id, f.id, !muted);
    } catch {
      toast.error("通知設定を変更できませんでした");
      return;
    }
    qc.invalidateQueries({ queryKey: ["mutes"] });
    toast(
      muted
        ? `${f.display_name}さんの通知をオンにしました`
        : `${f.display_name}さんの通知をオフにしました`,
    );
  }
  async function unblock(id: string) {
    const { error } = await supabase
      .from("blocks")
      .delete()
      .eq("id", id)
      .eq("blocker_id", me.data!.id);
    if (error) {
      toast.error("ブロックを解除できませんでした");
      return;
    }
    toast("ブロックを解除しました");
    refresh();
  }
  async function saveName() {
    if (!name?.trim()) return;
    const { error } = await supabase
      .from("profiles")
      .update({ display_name: name.trim() })
      .eq("id", me.data!.id);
    if (error) {
      toast.error("表示名を変更できませんでした");
      return;
    }
    setName(null);
    qc.invalidateQueries({ queryKey: ["me"] });
    toast.success("表示名を変更しました");
  }
  async function uploadAvatar(file: File) {
    const invalid = checkImage(file, PROFILE_IMAGE_MAX_MB);
    if (invalid) {
      toast.error(invalid);
      return;
    }
    const controller = new AbortController();
    setAvatarProgress(0);
    setAvatarStage("optimizing");
    const path = `${me.data!.id}/${crypto.randomUUID()}`;
    try {
      // Resize before the network request so storage and server-side request buffers stay small.
      const optimized = await shrinkPhoto(file, { maxDimension: 2048, quality: 0.82 });
      setAvatarStage("uploading");
      await uploadStorageFile(
        optimized,
        "avatars",
        path,
        (percent) => setAvatarProgress(10 + Math.round(percent * 0.9)),
        controller.signal,
      );
      const old = me.data!.avatar_path;
      const { error: profileError } = await supabase
        .from("profiles")
        .update({ avatar_path: path })
        .eq("id", me.data!.id);
      if (profileError) {
        await supabase.storage.from("avatars").remove([path]);
        throw profileError;
      }
      if (old) supabase.storage.from("avatars").remove([old]);
      qc.invalidateQueries({ queryKey: ["me"] });
      setAvatarProgress(100);
      toast.success("アイコンを変更しました");
    } catch (error) {
      await supabase.storage.from("avatars").remove([path]);
      console.error("avatar upload failed", error);
      toast.error("アイコンをアップロードできませんでした。時間をおいて再試行してください");
    } finally {
      controller.abort();
      setAvatarStage(null);
      setAvatarProgress(null);
    }
  }

  const incoming = requests.data?.filter((r) => r.incoming) ?? [];
  const outgoing = requests.data?.filter((r) => !r.incoming) ?? [];

  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <section className="rounded-3xl bg-card p-6 shadow-soft">
        {me.data && (
          <>
            <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
              <button
                className="group relative"
                onClick={() => fileRef.current?.click()}
                aria-label="アイコンを変更"
              >
                <UserAvatar
                  name={me.data.display_name}
                  path={me.data.avatar_path}
                  className="h-20 w-20 text-3xl"
                />
                <span className="absolute bottom-0 right-0 flex h-7 w-7 items-center justify-center rounded-full bg-secondary text-secondary-foreground shadow">
                  <Camera className="h-4 w-4" />
                </span>
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) uploadAvatar(f);
                  e.target.value = "";
                }}
              />
              {avatarProgress !== null && (
                <div className="mt-2 min-w-0 flex-1" aria-live="polite">
                  <div className="mb-1 flex items-center justify-between text-xs text-muted-foreground">
                    <span>
                      {avatarStage === "optimizing" ? "画像を最適化中…" : "アップロード中…"}
                    </span>
                    <span>{avatarProgress}%</span>
                  </div>
                  <div
                    className="h-2 overflow-hidden rounded-full bg-muted"
                    role="progressbar"
                    aria-label="プロフィール画像のアップロード進捗"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={avatarProgress}
                  >
                    <div
                      className="h-full rounded-full bg-primary transition-[width] duration-200"
                      style={{ width: `${avatarProgress}%` }}
                    />
                  </div>
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-muted-foreground">あなたのフレンドID</p>
                <div className="mt-1 flex min-w-0 flex-wrap items-center gap-2">
                  <span className="break-all font-mono text-lg font-bold text-primary sm:text-2xl sm:tracking-widest">
                    {fmt(me.data.friend_code)}
                  </span>
                  <Button
                    size="icon"
                    variant="secondary"
                    aria-label="コピー"
                    onClick={() => {
                      navigator.clipboard.writeText(me.data!.friend_code);
                      toast("コピーしました");
                    }}
                  >
                    <Copy className="h-4 w-4" />
                  </Button>
                  <Button
                    size="icon"
                    variant="secondary"
                    aria-label="QRコードを表示"
                    onClick={() => setShowQr((v) => !v)}
                  >
                    <QrCode className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </div>
            {showQr && (
              <div className="mt-4 flex flex-col items-center gap-2 rounded-2xl bg-muted p-4">
                <div className="rounded-2xl bg-[#ffffff] p-3">
                  <QRCodeSVG
                    value={`${window.location.origin}/add/${me.data.friend_code}`}
                    size={180}
                    marginSize={4}
                    level="H"
                    title="フレンド追加用QRコード"
                  />
                </div>
                <p className="text-center text-xs text-muted-foreground">
                  相手のスマホのカメラで読み込むと、あなたにフレンド申請が届きます。
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={async () => {
                    const link = `${window.location.origin}/add/${me.data!.friend_code}`;
                    try {
                      await navigator.clipboard.writeText(link);
                      toast.success("招待リンクをコピーしました");
                    } catch {
                      toast.error("リンクをコピーできませんでした");
                    }
                  }}
                >
                  招待リンクをコピー
                </Button>
              </div>
            )}
            <div className="mt-4 flex items-center gap-2">
              {name === null ? (
                <>
                  <span className="text-sm">
                    表示名: <b>{me.data.display_name}</b>
                  </span>
                  <Button variant="link" size="sm" onClick={() => setName(me.data!.display_name)}>
                    変更
                  </Button>
                </>
              ) : (
                <>
                  <Input value={name} maxLength={30} onChange={(e) => setName(e.target.value)} />
                  <Button size="sm" onClick={saveName}>
                    保存
                  </Button>
                </>
              )}
            </div>
          </>
        )}
        <form onSubmit={send} className="mt-6 min-w-0 space-y-2">
          <label htmlFor="friend-code-input" className="block text-sm font-bold">
            フレンドIDで追加
          </label>
          <div className="grid min-w-0 gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
            <Input
              ref={codeInputRef}
              id="friend-code-input"
              inputMode="numeric"
              autoComplete="off"
              aria-label="フレンドID（10桁または15桁）"
              placeholder="15桁のID"
              value={code}
              onChange={(e) => setCode(normalizeFriendCodeInput(e.target.value).slice(0, 15))}
              onPaste={(event) => {
                const pastedText = event.clipboardData.getData("text");
                const pastedCode = parseFriendCodeInput(pastedText, window.location.origin);
                event.preventDefault();
                if (!pastedCode || !isFriendCode(pastedCode)) {
                  toast.error("10桁または15桁のフレンドIDを貼り付けてください");
                  return;
                }
                setCode(pastedCode);
                toast.success("フレンドIDを貼り付けました");
              }}
              maxLength={15}
              className="min-w-0 font-mono"
            />
            <Button type="submit" className="w-full sm:w-auto">
              <UserPlus className="h-4 w-4" />
              申請
            </Button>
          </div>
          <p className="text-xs text-muted-foreground" aria-live="polite">
            {code.length}/15桁入力中。以前の10桁IDも使えます。
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            <Button
              type="button"
              variant="outline"
              className="w-full"
              onClick={() => void pasteFriendCode()}
            >
              <ClipboardPaste className="h-4 w-4" />
              貼り付け
            </Button>
            <Button
              type="button"
              variant="outline"
              className="w-full"
              onClick={() => setScanOpen(true)}
            >
              <QrCode className="h-4 w-4" />
              QRコードを読み取る
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            相手の15桁フレンドIDを入力するか、相手のQRコードを読み取ってください。以前の10桁IDも使えます。
          </p>
        </form>
        <FriendQrScanner
          open={scanOpen}
          onOpenChange={setScanOpen}
          onRead={(value) => {
            const scannedCode = parseFriendCodeFromQr(value, window.location.origin);
            if (!scannedCode) {
              toast.error("フレンド追加用のQRコードではありません");
              return;
            }
            setCode(scannedCode);
            toast.success("IDを読み取りました。申請ボタンで送信できます");
          }}
        />
      </section>

      <section className="rounded-3xl bg-card p-6 shadow-soft">
        <h2 className="font-bold">届いた申請</h2>
        {incoming.length === 0 && <p className="mt-2 text-sm text-muted-foreground">ありません</p>}
        <ul className="mt-2 space-y-2">
          {incoming.map((r) => (
            <li key={r.id} className="flex items-center gap-2 rounded-2xl bg-muted p-3">
              <UserAvatar
                name={r.other?.display_name ?? "ユ"}
                path={r.other?.avatar_path}
                className="h-8 w-8 text-sm"
              />
              <span className="mr-auto font-bold">{r.other?.display_name ?? "ユーザー"}</span>
              <Button size="sm" onClick={() => respond(r.id, "accepted")}>
                <Check className="h-4 w-4" />
                承認
              </Button>
              <Button size="sm" variant="outline" onClick={() => respond(r.id, "rejected")}>
                <X className="h-4 w-4" />
                拒否
              </Button>
            </li>
          ))}
        </ul>
        <h2 className="mt-6 font-bold">送った申請</h2>
        {outgoing.length === 0 && <p className="mt-2 text-sm text-muted-foreground">ありません</p>}
        <ul className="mt-2 space-y-2">
          {outgoing.map((r) => (
            <li key={r.id} className="flex items-center gap-2 rounded-2xl bg-muted p-3">
              <span className="mr-auto">
                {r.other?.display_name ?? "ユーザー"}
                <span className="ml-2 text-xs text-muted-foreground">承認待ち</span>
              </span>
              <Button size="sm" variant="ghost" onClick={() => cancel(r.id)}>
                取り消し
              </Button>
            </li>
          ))}
        </ul>
        <h2 className="mt-6 font-bold">フレンド（{friends.data?.length ?? 0}）</h2>
        <ul className="mt-2 space-y-1">
          {friends.data?.map((f) => (
            <li key={f.id} className="flex items-center gap-3 rounded-2xl p-2 hover:bg-muted">
              <UserAvatar
                userId={f.id}
                name={f.display_name}
                path={f.avatar_path}
                className="h-9 w-9"
              />
              <div className="mr-auto min-w-0">
                <p className="truncate font-bold">
                  {f.display_name}
                  {(mutes.data ?? []).includes(f.id) && (
                    <BellOff
                      aria-label="通知オフ"
                      className="ml-1 inline h-3.5 w-3.5 text-muted-foreground"
                    />
                  )}
                </p>
                {onlineIds.has(f.id) ? (
                  <p className="truncate text-xs text-primary">オンライン中</p>
                ) : (
                  lastSignIn.data &&
                  f.id in lastSignIn.data && (
                    <p className="truncate text-xs text-muted-foreground">
                      最終ログイン {lastSignInAgo(lastSignIn.data[f.id] ?? null)}
                    </p>
                  )
                )}
              </div>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button size="icon" variant="ghost" aria-label="メニュー">
                    <MoreVertical className="h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {(mutes.data ?? []).includes(f.id) ? (
                    <DropdownMenuItem onClick={() => toggleMute(f, true)}>
                      <Bell className="h-4 w-4" />
                      通知をオンにする
                    </DropdownMenuItem>
                  ) : (
                    <DropdownMenuItem onClick={() => toggleMute(f, false)}>
                      <BellOff className="h-4 w-4" />
                      通知をオフにする
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem onClick={() => unfriend(f)}>
                    <UserMinus className="h-4 w-4" />
                    フレンド解除
                  </DropdownMenuItem>
                  <DropdownMenuItem className="text-destructive" onClick={() => block(f)}>
                    <Ban className="h-4 w-4" />
                    ブロック
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </li>
          ))}
        </ul>
        {!!blocked.data?.length && (
          <>
            <h2 className="mt-6 font-bold">ブロック中</h2>
            <ul className="mt-2 space-y-2">
              {blocked.data.map((b) => (
                <li key={b.id} className="flex items-center gap-2 rounded-2xl bg-muted p-3">
                  <span className="mr-auto">{b.other?.display_name ?? "ユーザー"}</span>
                  <Button size="sm" variant="ghost" onClick={() => unblock(b.id)}>
                    解除
                  </Button>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}
