import { supabase } from "@/integrations/supabase/client";
import { notifyEvent } from "@/lib/notify.functions";

export type Profile = {
  id: string;
  display_name: string;
  friend_code: string;
  avatar_path: string | null;
};
const COLS = "id, display_name, friend_code, avatar_path";

export async function getMe(): Promise<Profile> {
  const { data: u } = await supabase.auth.getUser();
  const { data, error } = await supabase
    .from("profiles")
    .select(COLS)
    .eq("id", u.user!.id)
    .single();
  if (error) throw error;
  return data;
}

export async function getFriends(myId: string): Promise<Profile[]> {
  const { data } = await supabase
    .from("friend_requests")
    .select("sender_id, receiver_id")
    .eq("status", "accepted");
  const { data: blocks } = await supabase.from("blocks").select("blocked_id");
  const blocked = new Set((blocks ?? []).map((b) => b.blocked_id));
  const ids = [
    ...(data ?? [])
      .map((r) => (r.sender_id === myId ? r.receiver_id : r.sender_id))
      .filter((id) => !blocked.has(id)),
  ];
  if (!ids.length) return [];
  const { data: ps } = await supabase.from("profiles").select(COLS).in("id", ids);
  return ps ?? [];
}

export async function getProfiles(ids: string[]): Promise<Profile[]> {
  if (!ids.length) return [];
  const { data } = await supabase.from("profiles").select(COLS).in("id", ids);
  return data ?? [];
}

const urlCache = new Map<string, { url: string; exp: number }>();
export const CHAT_IMAGE_2K = {
  width: 2048,
  height: 2048,
  resize: "contain" as const,
  quality: 80,
};

export async function signedUrl(
  bucket: "avatars" | "chat-images",
  path: string,
  transform?: typeof CHAT_IMAGE_2K,
): Promise<string | null> {
  const key = `${bucket}:${path}:${transform ? "2k" : "original"}`;
  for (const [cachedKey, cached] of urlCache)
    if (cached.exp <= Date.now()) urlCache.delete(cachedKey);
  if (urlCache.size >= 100) {
    const oldest = urlCache.keys().next().value;
    if (oldest) urlCache.delete(oldest);
  }
  const hit = urlCache.get(key);
  if (hit && hit.exp > Date.now()) return hit.url;
  const { data } = await supabase.storage
    .from(bucket)
    .createSignedUrl(path, 3600, transform ? { transform } : undefined);
  if (!data?.signedUrl) return null;
  urlCache.set(key, { url: data.signedUrl, exp: Date.now() + 50 * 60 * 1000 });
  return data.signedUrl;
}

export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];
export const PROFILE_IMAGE_MAX_MB = 100;
export function checkImage(file: File, maxMb: number): string | null {
  if (!IMAGE_TYPES.includes(file.type)) return "PNG・JPEG・WebP・GIFの画像を選んでください";
  if (file.size > maxMb * 1024 * 1024) return `画像は${maxMb}MBまでです`;
  return null;
}

export async function startCall(kind: "video" | "audio", friendIds: string[], passcode?: string) {
  const { data: u } = await supabase.auth.getUser();
  const { data: call, error } = await supabase
    .from("calls")
    .insert({ host_id: u.user!.id, kind })
    .select("id")
    .single();
  if (error) throw error;
  if (friendIds.length) {
    const { error: e2 } = await supabase
      .from("call_invites")
      .insert(friendIds.map((user_id) => ({ call_id: call.id, user_id })));
    if (e2) throw e2;
  }
  if (passcode) {
    const { error: e3 } = await supabase.rpc("set_call_passcode", { c: call.id, pw: passcode });
    if (e3) throw e3;
  }
  notifyEvent({ data: { kind: "call", id: call.id } }).catch(() => {});
  return call.id;
}

export async function getUnread(myId: string): Promise<Record<string, number>> {
  const { data } = await supabase
    .from("messages")
    .select("sender_id")
    .eq("receiver_id", myId)
    .is("read_at", null)
    .is("deleted_at", null)
    .limit(1000);
  const out: Record<string, number> = {};
  for (const r of data ?? []) out[r.sender_id] = (out[r.sender_id] ?? 0) + 1;
  return out;
}

export type NotifSettings = {
  messages: boolean;
  calls: boolean;
  ringtone: boolean;
  friend_requests: boolean;
};
export const DEFAULT_NOTIF: NotifSettings = {
  messages: true,
  calls: true,
  ringtone: true,
  friend_requests: true,
};

export async function getNotifSettings(userId: string): Promise<NotifSettings> {
  const { data } = await supabase
    .from("notification_settings")
    .select("messages, calls, ringtone, friend_requests")
    .eq("user_id", userId)
    .maybeSingle();
  return data ?? DEFAULT_NOTIF;
}

export async function saveNotifSettings(userId: string, s: NotifSettings) {
  const { error } = await supabase
    .from("notification_settings")
    .upsert({ user_id: userId, ...s, updated_at: new Date().toISOString() });
  if (error) throw error;
}

export async function getMutes(): Promise<string[]> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return [];
  const { data } = await supabase
    .from("friend_mutes")
    .select("friend_id")
    .eq("user_id", auth.user.id);
  return (data ?? []).map((r) => r.friend_id);
}

export async function setMuted(userId: string, friendId: string, muted: boolean) {
  if (muted) {
    const { error } = await supabase
      .from("friend_mutes")
      .upsert({ user_id: userId, friend_id: friendId }, { onConflict: "user_id,friend_id" });
    if (error) throw error;
  } else {
    const { error } = await supabase
      .from("friend_mutes")
      .delete()
      .eq("user_id", userId)
      .eq("friend_id", friendId);
    if (error) throw error;
  }
}

/** Which conversation is open right now, so in-app message alerts skip it. */
export const chatState: { openFriendId: string | null; openGroupId: string | null } = {
  openFriendId: null,
  openGroupId: null,
};

export type Group = {
  id: string;
  name: string;
  group_code: string;
  created_by: string;
  muted: boolean;
  last_read_at: string;
};

export async function getGroups(myId: string): Promise<Group[]> {
  const modern = await supabase
    .from("group_members")
    .select(
      "group_id, muted, last_read_at, chat_groups(id, name, created_at, created_by, group_code)",
    )
    .eq("user_id", myId);
  // Keep existing groups visible while a deployment is waiting for migration 0005.
  // Selecting a not-yet-created group_code column otherwise makes the whole list look empty.
  const result = modern.error
    ? await supabase
        .from("group_members")
        .select("group_id, muted, last_read_at, chat_groups(id, name, created_at, created_by)")
        .eq("user_id", myId)
    : modern;
  if (result.error) throw result.error;
  return (result.data ?? [])
    .filter((r) => r.chat_groups)
    .map((r) => {
      const group = r.chat_groups as unknown as {
        id: string;
        name: string;
        created_by: string;
        group_code?: string | null;
      };
      return {
        id: r.group_id,
        name: group.name,
        group_code: group.group_code ?? "",
        created_by: group.created_by,
        muted: r.muted,
        last_read_at: r.last_read_at,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, "ja"));
}

/** Unread message count per group (messages from others after my last read). */
export async function getGroupUnread(myId: string): Promise<Record<string, number>> {
  const groups = await getGroups(myId);
  const out: Record<string, number> = {};
  await Promise.all(
    groups.map(async (g) => {
      const { count } = await supabase
        .from("group_messages")
        .select("id", { count: "exact", head: true })
        .eq("group_id", g.id)
        .neq("sender_id", myId)
        .gt("created_at", g.last_read_at)
        .is("deleted_at", null);
      if (count) out[g.id] = count;
    }),
  );
  return out;
}

export async function createGroup(name: string, memberIds: string[]): Promise<string> {
  const { data, error } = await supabase.rpc("create_group", { _name: name, _members: memberIds });
  if (error) throw error;
  return data as string;
}

export const PENDING_CODE_KEY = "soratalk-pending-friend-code";

/** When each accepted friend last signed in (friend id → ISO time, or null if never). */
export async function getFriendsLastSignIn(): Promise<Record<string, string | null>> {
  const { data, error } = await supabase.rpc("get_friends_last_sign_in");
  if (error) throw error;
  const out: Record<string, string | null> = {};
  for (const r of data ?? []) out[r.friend_id] = r.last_sign_in_at ?? null;
  return out;
}
