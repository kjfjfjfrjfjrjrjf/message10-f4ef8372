import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

export const REACTION_EMOJIS = ["👍", "❤️", "😂", "😮", "😢", "🙏"] as const;
export type Reaction = {
  id: string;
  message_id: string | null;
  group_message_id: string | null;
  user_id: string;
  emoji: string;
};
export type ReactionCount = { emoji: string; count: number; mine: boolean; userIds: string[] };

/** Per-emoji totals for one message, in the fixed emoji order, with whether I reacted. */
export function summarizeReactions(reactions: Reaction[], myId: string): ReactionCount[] {
  return REACTION_EMOJIS.flatMap((emoji) => {
    const hits = reactions.filter((r) => r.emoji === emoji);
    return hits.length
      ? [
          {
            emoji,
            count: hits.length,
            mine: hits.some((r) => r.user_id === myId),
            userIds: hits.map((r) => r.user_id),
          },
        ]
      : [];
  });
}

/** Pinned items first; the existing order is kept inside each half. */
export function pinnedFirst<T extends { id: string }>(
  items: T[],
  pinned: ReadonlySet<string>,
): T[] {
  return [...items.filter((i) => pinned.has(i.id)), ...items.filter((i) => !pinned.has(i.id))];
}

export type Pins = { friend: string[]; group: string[] };
export async function getPins(): Promise<Pins> {
  const { data, error } = await supabase.from("chat_pins").select("kind, target_id");
  if (error) throw error;
  const out: Pins = { friend: [], group: [] };
  for (const r of data ?? []) (r.kind === "group" ? out.group : out.friend).push(r.target_id);
  return out;
}

export async function setPinned(kind: "friend" | "group", id: string, pinned: boolean) {
  const { error } = pinned
    ? await supabase.from("chat_pins").insert({ kind, target_id: id })
    : await supabase.from("chat_pins").delete().eq("kind", kind).eq("target_id", id);
  if (error) throw error;
}

const COLS = "id, message_id, group_message_id, user_id, emoji";

/** Reactions of one open conversation, kept live, grouped by message id. */
export function useReactions(kind: "friend" | "group", id: string, myId: string) {
  const [list, setList] = useState<Reaction[]>([]);
  const col = kind === "group" ? "group_message_id" : "message_id";

  const load = useCallback(async () => {
    const { data } =
      kind === "group"
        ? await supabase
            .from("message_reactions")
            .select(`${COLS}, group_messages!inner(group_id)`)
            .eq("group_messages.group_id", id)
        : await supabase
            .from("message_reactions")
            .select(`${COLS}, messages!inner(sender_id)`)
            .or(`sender_id.eq.${id},receiver_id.eq.${id}`, { referencedTable: "messages" });
    setList(
      (data ?? []).map(({ id: rid, message_id, group_message_id, user_id, emoji }) => ({
        id: rid,
        message_id,
        group_message_id,
        user_id,
        emoji,
      })),
    );
  }, [kind, id]);

  useEffect(() => {
    setList([]);
    load();
    const ch = supabase
      .channel(`reactions-${id}-${Math.random().toString(36).slice(2)}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "message_reactions" },
        () => {
          load();
        },
      )
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "message_reactions" },
        (p) => {
          const gone = (p.old as { id?: string }).id;
          if (gone) setList((prev) => prev.filter((r) => r.id !== gone));
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [id, load]);

  const forMessage = (messageId: string) =>
    summarizeReactions(
      list.filter((r) => r[col] === messageId),
      myId,
    );

  async function toggle(messageId: string, emoji: string) {
    const mine = list.find((r) => r[col] === messageId && r.user_id === myId && r.emoji === emoji);
    if (mine) {
      setList((prev) => prev.filter((r) => r.id !== mine.id));
      const { error } = await supabase.from("message_reactions").delete().eq("id", mine.id);
      if (error) {
        toast.error("リアクションを外せませんでした");
        load();
      }
      return;
    }
    const { data, error } = await supabase
      .from("message_reactions")
      .insert({
        emoji,
        message_id: kind === "group" ? null : messageId,
        group_message_id: kind === "group" ? messageId : null,
      })
      .select(COLS)
      .single();
    if (error) {
      toast.error("リアクションを付けられませんでした");
      return;
    }
    setList((prev) => (prev.some((r) => r.id === data.id) ? prev : [...prev, data]));
  }

  return { forMessage, toggle };
}
