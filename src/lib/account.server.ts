import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { DeleteAccountResult } from "./account";

/** Deletes the account for good: its messages, friends, files and the sign-in itself. The last admin is refused so the admin screen stays reachable. */
export async function deleteAccountAs(userId: string): Promise<DeleteAccountResult> {
  const { data: admins, error: adminsError } = await supabaseAdmin
    .from("user_roles")
    .select("user_id")
    .eq("role", "admin");
  if (adminsError || !admins) {
    console.error("user_roles lookup failed", adminsError?.message ?? "No data returned");
    return { ok: false, error: "削除できませんでした" };
  }
  const adminIds = admins.map((r) => r.user_id);
  if (adminIds.includes(userId) && adminIds.every((id) => id === userId)) {
    return {
      ok: false,
      error: "管理者があなただけなので削除できません。先に別の人を管理者にしてください",
    };
  }
  const { data: paths, error } = await supabaseAdmin.rpc("delete_account_data", { _user: userId });
  if (error) {
    console.error("delete_account_data failed", error.message);
    return { ok: false, error: "削除できませんでした" };
  }
  if (paths && paths.length > 0) await supabaseAdmin.storage.from("chat-images").remove(paths);
  const { data: avatars } = await supabaseAdmin.storage.from("avatars").list(userId);
  if (avatars && avatars.length > 0)
    await supabaseAdmin.storage.from("avatars").remove(avatars.map((f) => `${userId}/${f.name}`));
  const { error: authError } = await supabaseAdmin.auth.admin.deleteUser(userId);
  if (authError) {
    console.error("deleteUser failed", authError.message);
    return { ok: false, error: "削除できませんでした" };
  }
  return { ok: true };
}
