import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { UsersRound } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { getMyGroupInvites, respondGroupInvite, type GroupInvite } from "@/lib/group-invites";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { UserAvatar } from "@/components/UserAvatar";

/**
 * グループに招待されたときに「参加しますか？」を表示するダイアログ。
 * AppShell に置くと、どの画面にいても招待が届いた瞬間に表示されます。
 */
export function GroupInvitePrompt({ userId }: { userId: string }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);

  const invites = useQuery({
    queryKey: ["group-invites", userId],
    queryFn: getMyGroupInvites,
    refetchInterval: 60_000,
  });

  useEffect(() => {
    const ch = supabase
      .channel(`group-invites-${userId}-${Math.random().toString(36).slice(2)}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "group_invites", filter: `invitee_id=eq.${userId}` },
        () => {
          void qc.invalidateQueries({ queryKey: ["group-invites", userId] });
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [userId, qc]);

  const current = (invites.data ?? [])[0];

  async function respond(invite: GroupInvite, accept: boolean) {
    setBusy(true);
    try {
      const groupId = await respondGroupInvite(invite.invite_id, accept);
      qc.setQueryData<GroupInvite[]>(["group-invites", userId], (old) =>
        (old ?? []).filter((i) => i.invite_id !== invite.invite_id),
      );
      void qc.invalidateQueries({ queryKey: ["group-invites", userId] });
      void qc.invalidateQueries({ queryKey: ["groups"] });
      void qc.invalidateQueries({ queryKey: ["group-unread"] });
      if (accept) {
        if (groupId) {
          toast.success(`「${invite.group_name}」に参加しました`);
          navigate({ to: "/chats", search: { group: groupId } });
        } else {
          toast("この招待はすでに回答済みです");
        }
      } else {
        toast(
          groupId
            ? `「${invite.group_name}」にはすでに参加しています`
            : `「${invite.group_name}」への招待を断りました`,
        );
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "返事を送れませんでした");
      void qc.invalidateQueries({ queryKey: ["group-invites", userId] });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={!!current}>
      <DialogContent
        className="max-w-sm"
        onInteractOutside={(e) => e.preventDefault()}
        onEscapeKeyDown={(e) => e.preventDefault()}
      >
        {current && (
          <>
            <DialogHeader className="items-center text-center">
              <div className="mb-1 flex h-14 w-14 items-center justify-center rounded-full bg-secondary text-primary">
                <UsersRound className="h-7 w-7" />
              </div>
              <DialogTitle>グループに招待されました</DialogTitle>
              <DialogDescription>
                {`${current.inviter_name}さんから「${current.group_name}」に招待されています。参加しますか？`}
              </DialogDescription>
            </DialogHeader>

            <div className="flex items-center gap-3 rounded-2xl bg-muted p-3">
              <UserAvatar
                userId={current.inviter_id}
                name={current.inviter_name}
                path={current.inviter_avatar}
                className="h-10 w-10 text-sm"
              />
              <div className="min-w-0">
                <p className="truncate font-bold">{current.group_name}</p>
                <p className="text-xs text-muted-foreground">
                  招待者 {current.inviter_name}さん・{current.member_count}人のグループ
                </p>
              </div>
            </div>

            <div className="grid gap-2">
              <Button disabled={busy} onClick={() => respond(current, true)}>
                {busy ? "処理中…" : "参加する"}
              </Button>
              <Button variant="outline" disabled={busy} onClick={() => respond(current, false)}>
                参加しない
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
