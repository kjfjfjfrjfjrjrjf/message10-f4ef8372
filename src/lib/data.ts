import { supabase } from "@/integrations/supabase/client";
import type { SupabaseClient } from "@supabase/supabase-js";
// Untyped access for optional notification columns that may not exist yet.
const looseDb = supabase as unknown as SupabaseClient;
import { notifyEvent } from "@/lib/notify.functions";

export type Profile = {
  id: string;
  display_name: string;
  friend_code: string;
  avatar_path: string | null;
};
const COLS = "id, display_name, friend_code, avatar_path";

// The local session supplies an ID only; database/storage RLS still authenticates every request.
async function getSessionUser() {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  return data.session?.user ?? null;
}

export async function getMe(): Promise<Profile> {
  const user = await getSessionUser();
  if (!user) throw new Error("ログインしてください");
  const { data, error } = await supabase.from("profiles").select(COLS).eq("id", user.id).single();
  if (error) throw error;
  return data;
}

export async function getFriends(myId: string): Promise<Profile[]> {
  const [requests, blockResult] = await Promise.all([
    supabase
      .from("friend_requests")
      .select("sender_id, receiver_id")
      .eq("status", "accepted")
      .or(`sender_id.eq.${myId},receiver_id.eq.${myId}`),
    supabase.from("blocks").select("blocked_id").eq("blocker_id", myId),
  ]);
  if (requests.error) throw requests.error;
  if (blockResult.error) throw blockResult.error;
  const { data } = requests;
  const { data: blocks } = blockResult;
  const blocked = new Set((blocks ?? []).map((b) => b.blocked_id));
  const ids = [
    ...new Set(
      (data ?? [])
        .map((r) => (r.sender_id === myId ? r.receiver_id : r.sender_id))
        .filter((id) => !blocked.has(id)),
    ),
  ];
  if (!ids.length) return [];
  const { data: ps, error } = await supabase.from("profiles").select(COLS).in("id", ids);
  if (error) throw error;
  return ps ?? [];
}

export async function getProfiles(ids: string[]): Promise<Profile[]> {
  if (!ids.length) return [];
  const { data, error } = await supabase
    .from("profiles")
    .select(COLS)
    .in("id", [...new Set(ids)]);
  if (error) throw error;
  return data ?? [];
}

const urlCache = new Map<string, { url: string; exp: number }>();
const urlRequests = new Map<string, Promise<string | null>>();
const URL_CACHE_LIMIT = 100;
const URL_CACHE_TTL = 50 * 60 * 1000;
let urlCacheUserId: string | null = null;
let urlCacheGeneration = 0;
let urlAuthEvents = 0;
let urlAuthListening = false;
let urlAuthReady: Promise<void> | undefined;

function setUrlCacheIdentity(userId: string | null, signedOut = false) {
  if (userId !== urlCacheUserId || signedOut) {
    urlCacheUserId = userId;
    urlCacheGeneration++;
    urlCache.clear();
    urlRequests.clear();
  }
}

// Initialize lazily: importing image validation must not initialize the generated client.
function ensureUrlCacheIdentity(): Promise<void> {
  if (!urlAuthListening) {
    supabase.auth.onAuthStateChange((event, session) => {
      urlAuthEvents++;
      setUrlCacheIdentity(session?.user.id ?? null, event === "SIGNED_OUT");
    });
    urlAuthListening = true;
  }
  if (!urlAuthReady) {
    const events = urlAuthEvents;
    urlAuthReady = getSessionUser()
      .then((user) => {
        // An auth event delivered while loading the session is newer than that snapshot.
        if (events === urlAuthEvents) setUrlCacheIdentity(user?.id ?? null);
      })
      .catch((error) => {
        urlAuthReady = undefined;
        throw error;
      });
  }
  return urlAuthReady;
}

type ImageTransform = NonNullable<
  NonNullable<
    Parameters<ReturnType<typeof supabase.storage.from>["createSignedUrl"]>[2]
  >["transform"]
>;

export const CHAT_IMAGE_8K = {
  width: 7680,
  height: 7680,
  resize: "contain" as const,
  quality: 80,
};

export async function signedUrl(
  bucket: "avatars" | "chat-images",
  path: string,
  transform?: ImageTransform,
): Promise<string | null> {
  const options = transform ? { ...transform } : undefined;
  // Include every transform property and canonicalize order, without changing the original request.
  const transformKey = options
    ? Object.entries(options)
        .filter(([, value]) => value !== undefined)
        .sort(([a], [b]) => a.localeCompare(b))
    : null;
  await ensureUrlCacheIdentity();
  if (!urlCacheUserId) return null;
  const generation = urlCacheGeneration;
  const key = JSON.stringify([urlCacheUserId, bucket, path, transformKey]);
  const hit = urlCache.get(key);
  if (hit) {
    urlCache.delete(key);
    if (hit.exp > Date.now()) {
      urlCache.set(key, hit); // Refresh recency, not expiry. No sweep or eviction on hits.
      return hit.url;
    }
  }
  const pending = urlRequests.get(key);
  if (pending) return pending;
  const request = (async () => {
    const { data } = await supabase.storage
      .from(bucket)
      .createSignedUrl(path, 3600, options ? { transform: options } : undefined);
    // Never hand a URL from a previous identity back to a mounted component or restore its cache.
    if (generation !== urlCacheGeneration || !data?.signedUrl) return null;
    if (urlCache.size >= URL_CACHE_LIMIT) {
      const oldest = urlCache.keys().next().value;
      if (oldest !== undefined) urlCache.delete(oldest);
    }
    urlCache.set(key, { url: data.signedUrl, exp: Date.now() + URL_CACHE_TTL });
    return data.signedUrl;
  })();
  urlRequests.set(key, request);
  try {
    return await request;
  } finally {
    // An old request must not delete a newer one after sign-out/sign-in to the same account.
    if (urlRequests.get(key) === request) urlRequests.delete(key);
  }
}

export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];
export const PROFILE_IMAGE_MAX_MB = 100;
export function checkImage(file: File, maxMb: number): string | null {
  if (!IMAGE_TYPES.includes(file.type)) return "PNG・JPEG・WebP・GIFの画像を選んでください";
  if (file.size > maxMb * 1024 * 1024) return `画像は${maxMb}MBまでです`;
  return null;
}

export async function startCall(kind: "video" | "audio", friendIds: string[], passcode?: string) {
  const user = await getSessionUser();
  if (!user) throw new Error("ログインしてください");
  const { data: call, error } = await supabase
    .from("calls")
    .insert({ host_id: user.id, kind })
    .select("id")
    .single();
  if (error) throw error;
  if (passcode) {
    const { error: e3 } = await supabase.rpc("set_call_passcode", { c: call.id, pw: passcode });
    if (e3) throw e3;
  }
  if (friendIds.length) {
    const { error: e2 } = await supabase
      .from("call_invites")
      .insert(friendIds.map((user_id) => ({ call_id: call.id, user_id })));
    if (e2) throw e2;
  }
  notifyEvent({ data: { kind: "call", id: call.id } }).catch(() => {});
  return call.id;
}

export async function getUnread(myId: string): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  let cursor: string | undefined;
  while (true) {
    let request = supabase
      .from("messages")
      .select("id, sender_id")
      .eq("receiver_id", myId)
      .is("read_at", null)
      .is("deleted_at", null)
      .order("id", { ascending: true });
    if (cursor) request = request.gt("id", cursor);
    const { data, error } = await request.limit(1000);
    if (error) throw error;
    const rows = data ?? [];
    for (const row of rows) out[row.sender_id] = (out[row.sender_id] ?? 0) + 1;
    if (rows.length < 1000) break;
    cursor = rows[rows.length - 1]!.id;
  }
  return out;
}

export type NotifSettings = {
  messages: boolean;
  calls: boolean;
  ringtone: boolean;
  friend_requests: boolean;
  hide_content: boolean;
  quiet_hours_enabled: boolean;
  quiet_hours_start: string;
  quiet_hours_end: string;
  quiet_hours_days: number[];
  quiet_hours_timezone: string;
  /** False when the account-level columns have not reached the connected database yet. */
  advanced_settings_available?: boolean;
};
export const DEFAULT_NOTIF: NotifSettings = {
  messages: true,
  calls: true,
  ringtone: true,
  friend_requests: true,
  hide_content: false,
  quiet_hours_enabled: false,
  quiet_hours_start: "22:00",
  quiet_hours_end: "07:00",
  quiet_hours_days: [0, 1, 2, 3, 4, 5, 6],
  quiet_hours_timezone: "UTC",
  advanced_settings_available: true,
};

function missingAdvancedNotificationColumns(error: { code?: string; message?: string } | null) {
  if (!error) return false;
  return (
    error.code === "42703" ||
    error.code === "PGRST204" ||
    error.code === "PGRST200" ||
    /column .* does not exist|could not find .* column|schema cache/i.test(error.message ?? "")
  );
}

function legacyNotificationSettings(row: Partial<NotifSettings> | null): NotifSettings {
  return {
    ...DEFAULT_NOTIF,
    ...row,
    hide_content: false,
    quiet_hours_enabled: false,
    quiet_hours_start: DEFAULT_NOTIF.quiet_hours_start,
    quiet_hours_end: DEFAULT_NOTIF.quiet_hours_end,
    quiet_hours_days: DEFAULT_NOTIF.quiet_hours_days,
    quiet_hours_timezone: DEFAULT_NOTIF.quiet_hours_timezone,
    advanced_settings_available: false,
  };
}

export async function getNotifSettings(userId: string): Promise<NotifSettings> {
  const advanced = await looseDb
    .from("notification_settings")
    .select(
      "messages, calls, ringtone, friend_requests, hide_content, quiet_hours_enabled, quiet_hours_start, quiet_hours_end, quiet_hours_days, quiet_hours_timezone",
    )
    .eq("user_id", userId)
    .maybeSingle();
  if (!advanced.error)
    return { ...DEFAULT_NOTIF, ...advanced.data, advanced_settings_available: true };
  if (!missingAdvancedNotificationColumns(advanced.error)) throw advanced.error;
  const legacy = await supabase
    .from("notification_settings")
    .select("messages, calls, ringtone, friend_requests")
    .eq("user_id", userId)
    .maybeSingle();
  if (legacy.error) throw legacy.error;
  return legacyNotificationSettings(legacy.data);
}

export async function saveNotifSettings(userId: string, s: NotifSettings) {
  const { advanced_settings_available: _available, ...values } = s;
  const advanced = await looseDb
    .from("notification_settings")
    .upsert({ user_id: userId, ...values, updated_at: new Date().toISOString() });
  if (!advanced.error) return;
  if (!missingAdvancedNotificationColumns(advanced.error)) throw advanced.error;
  const { error } = await supabase.from("notification_settings").upsert({
    user_id: userId,
    messages: s.messages,
    calls: s.calls,
    ringtone: s.ringtone,
    friend_requests: s.friend_requests,
    updated_at: new Date().toISOString(),
  });
  if (error) throw error;
}

export async function getMutes(): Promise<string[]> {
  const user = await getSessionUser();
  if (!user) return [];
  const { data, error } = await supabase
    .from("friend_mutes")
    .select("friend_id")
    .eq("user_id", user.id);
  if (error) throw error;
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
export async function getGroupUnread(
  myId: string,
  knownGroups?: readonly Pick<Group, "id" | "last_read_at">[],
): Promise<Record<string, number>> {
  // Callers may reuse their current user's membership query; undefined preserves the fallback.
  const groups = knownGroups ?? (await getGroups(myId));
  const out: Record<string, number> = {};
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(6, groups.length) }, async () => {
      let g;
      while ((g = groups[next++])) {
        const { count, error } = await supabase
          .from("group_messages")
          .select("id", { count: "exact", head: true })
          .eq("group_id", g.id)
          .neq("sender_id", myId)
          .gt("created_at", g.last_read_at)
          .is("deleted_at", null);
        if (error) throw error;
        if (count) out[g.id] = count;
      }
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
