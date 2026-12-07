import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { AdminActionResult } from "./admin";

export type AdminAccount = {
  id: string;
  email: string | null;
  displayName: string;
  friendCode: string | null;
  createdAt: string;
  lastSignInAt: string | null;
  isAdmin: boolean;
};

export async function isAdmin(userId: string): Promise<boolean> {
  const { data } = await supabaseAdmin
    .from("user_roles")
    .select("id")
    .eq("user_id", userId)
    .eq("role", "admin")
    .maybeSingle();
  return !!data;
}

/** The later of the last sign-in and the last time the account came online. */
export function latestOf(a: string | null, b: string | null): string | null {
  if (!a || !b) return a ?? b;
  return new Date(a).getTime() >= new Date(b).getTime() ? a : b;
}

/** Every registered account's email and display name. Never returns passwords or hashes. */
export async function listAccounts(): Promise<AdminAccount[]> {
  const users: { id: string; email?: string; created_at: string; last_sign_in_at?: string }[] = [];
  for (let page = 1; page <= 50; page++) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new Error("アカウント一覧を取得できませんでした");
    users.push(...data.users);
    if (data.users.length < 1000) break;
  }
  const { data: profiles } = await supabaseAdmin
    .from("profiles")
    .select("id, display_name, friend_code");
  const names = new Map((profiles ?? []).map((p) => [p.id, p]));
  const { data: seen } = await supabaseAdmin.from("user_activity").select("user_id, last_seen_at");
  const lastSeen = new Map((seen ?? []).map((s) => [s.user_id, s.last_seen_at]));
  const { data: roles } = await supabaseAdmin
    .from("user_roles")
    .select("user_id")
    .eq("role", "admin");
  const admins = new Set((roles ?? []).map((r) => r.user_id));
  return users
    .map((u) => ({
      id: u.id,
      email: u.email ?? null,
      displayName: names.get(u.id)?.display_name ?? "ユーザー",
      friendCode: names.get(u.id)?.friend_code ?? null,
      createdAt: u.created_at,
      lastSignInAt: latestOf(u.last_sign_in_at ?? null, lastSeen.get(u.id) ?? null),
      isAdmin: admins.has(u.id),
    }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Gives or removes access to the admin screen. Only an admin may do this, and never to remove their own access. */
export async function setAdminAs(
  callerId: string,
  targetId: string,
  makeAdmin: boolean,
): Promise<AdminActionResult> {
  if (!(await isAdmin(callerId))) return { ok: false, error: "この操作をする権限がありません" };
  if (!makeAdmin && targetId === callerId)
    return { ok: false, error: "自分の管理者権限は外せません" };
  const { error } = makeAdmin
    ? await supabaseAdmin
        .from("user_roles")
        .upsert(
          { user_id: targetId, role: "admin" },
          { onConflict: "user_id,role", ignoreDuplicates: true },
        )
    : await supabaseAdmin.from("user_roles").delete().eq("user_id", targetId).eq("role", "admin");
  if (error) {
    console.error("setAdminAs failed", error.message);
    return { ok: false, error: "変更できませんでした" };
  }
  return { ok: true };
}

async function readSettings() {
  const { data } = await supabaseAdmin
    .from("admin_settings")
    .select("entry_code, change_salt, change_hash")
    .maybeSingle();
  return data;
}

/** The number currently opening the admin screen (shown to admins only). */
export async function getEntryCode(): Promise<string | null> {
  return (await readSettings())?.entry_code ?? null;
}

/** Whether the typed number opens the admin screen for this caller: only an admin gets a yes, so everyone else sees the ordinary friend-code message. */
export async function opensAdminScreen(callerId: string, code: string): Promise<boolean> {
  return (await isAdmin(callerId)) && (await matchesEntryCode(code));
}

/** Whether the typed number is the stored one. */
export async function matchesEntryCode(code: string): Promise<boolean> {
  const s = await readSettings();
  return !!s && s.entry_code === code;
}

async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Changes the number that opens the admin screen. Needs the admin role and the change password (stored only as a salted hash). */
export async function changeEntryCodeAs(
  callerId: string,
  newCode: string,
  changePassword: string,
): Promise<AdminActionResult> {
  if (!(await isAdmin(callerId))) return { ok: false, error: "この操作をする権限がありません" };
  const s = await readSettings();
  if (!s) return { ok: false, error: "変更できませんでした" };
  if ((await sha256Hex(`${s.change_salt}:${changePassword}`)) !== s.change_hash)
    return { ok: false, error: "変更用のパスワードが違います" };
  const { error } = await supabaseAdmin
    .from("admin_settings")
    .update({ entry_code: newCode, updated_at: new Date().toISOString() })
    .eq("id", true);
  if (error) {
    console.error("changeEntryCodeAs failed", error.message);
    return { ok: false, error: "変更できませんでした" };
  }
  return { ok: true };
}
