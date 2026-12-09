import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Cloud } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PENDING_CODE_KEY } from "@/lib/data";
import { notifyEvent } from "@/lib/notify.functions";
import { isFriendCode } from "@/lib/friend-add";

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

function AddFriendPage() {
  const { code } = Route.useParams();
  const navigate = useNavigate();
  const [msg, setMsg] = useState("フレンド申請を送っています…");

  useEffect(() => {
    const clean = code.normalize("NFKC").replace(/\D/g, "");
    if (!isFriendCode(clean)) {
      setMsg("QRコードが正しくありません");
      return;
    }
    (async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) {
        localStorage.setItem(PENDING_CODE_KEY, clean);
        toast("ログインすると、フレンド申請が自動で送られます");
        navigate({ to: "/auth", replace: true });
        return;
      }
      const { data, error } = await supabase.rpc("send_friend_request", { code: clean });
      if (error) {
        toast.error(error.message);
        navigate({ to: "/friends", replace: true });
        return;
      }
      toast.success(data === "accepted" ? "フレンドになりました！" : "フレンド申請を送りました");
      if (data === "sent") notifyEvent({ data: { kind: "friend_request" } }).catch(() => {});
      navigate({ to: "/friends", replace: true });
    })();
  }, [code, navigate]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-sky p-4">
      <div className="rounded-3xl bg-card p-8 text-center shadow-soft">
        <div className="mb-3 flex items-center justify-center gap-2 text-xl font-extrabold text-primary">
          <Cloud /> そらトーク
        </div>
        <p>{msg}</p>
      </div>
    </div>
  );
}
