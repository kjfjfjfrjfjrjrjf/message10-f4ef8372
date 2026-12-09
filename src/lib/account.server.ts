import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { DeleteAccountResult } from "./account";

const deletionError = "削除できませんでした";

/** Deletes the account for good: its messages, friends, files and the sign-in itself. The last admin is refused so the admin screen stays reachable. */
export async function deleteAccountAs(userId: string): Promise<DeleteAccountResult> {
  const { data: admins, error: adminsError } = await supabaseAdmin
    .from("user_roles")
    .select("user_id")
    .eq("role", "admin");
  if (adminsError || !admins) {
    console.error("user_roles lookup failed", adminsError?.message ?? "No data returned");
    return { ok: false, error: deletionError };
  }
  const adminIds = admins.map((r) => r.user_id);
  if (adminIds.includes(userId) && adminIds.every((id) => id === userId)) {
    return {
      ok: false,
      error: "管理者があなただけなので削除できません。先に別の人を管理者にしてください",
    };
  }

  const { data: ownedGroups, error: groupsError } = await supabaseAdmin
    .from("chat_groups")
    .select("id")
    .eq("created_by", userId);
  if (groupsError || !ownedGroups) {
    console.error("chat_groups lookup failed", groupsError?.message ?? "No data returned");
    return { ok: false, error: deletionError };
  }

  if (ownedGroups.length > 0) {
    const { data: members, error: membersError } = await supabaseAdmin
      .from("group_members")
      .select("group_id, user_id")
      .in(
        "group_id",
        ownedGroups.map((group) => group.id),
      );
    if (membersError || !members) {
      console.error("group_members lookup failed", membersError?.message ?? "No data returned");
      return { ok: false, error: deletionError };
    }

    for (const group of ownedGroups) {
      const remainingMember = members.find(
        (member) => member.group_id === group.id && member.user_id !== userId,
      );
      if (!remainingMember) continue;

      const { error: transferError } = await supabaseAdmin
        .from("chat_groups")
        .update({ created_by: remainingMember.user_id })
        .eq("id", group.id);
      if (transferError) {
        console.error("chat_groups ownership transfer failed", transferError.message);
        return { ok: false, error: deletionError };
      }
    }
  }

  const { error: requestsError } = await supabaseAdmin
    .from("group_join_requests")
    .delete()
    .eq("requester_id", userId);
  if (requestsError) {
    console.error("group_join_requests cleanup failed", requestsError.message);
    return { ok: false, error: deletionError };
  }

  const { data: paths, error: cleanupError } = await supabaseAdmin.rpc("delete_account_data", {
    _user: userId,
  });
  if (cleanupError || !Array.isArray(paths)) {
    console.error(
      "delete_account_data failed",
      cleanupError?.message ?? "No storage paths returned",
    );
    return { ok: false, error: deletionError };
  }

  // Keep the SQL-returned paths intact until storage removal has completed.
  const imagePaths = paths;
  if (imagePaths.length > 0) {
    const { error: imageRemovalError } = await supabaseAdmin.storage
      .from("chat-images")
      .remove(imagePaths);
    if (imageRemovalError) {
      console.error("chat-images cleanup failed", imageRemovalError.message);
      return { ok: false, error: deletionError };
    }
  }

  const { data: avatars, error: avatarListError } = await supabaseAdmin.storage
    .from("avatars")
    .list(userId);
  if (avatarListError || !avatars) {
    console.error("avatars lookup failed", avatarListError?.message ?? "No data returned");
    return { ok: false, error: deletionError };
  }
  const avatarPaths = avatars.map((file) => `${userId}/${file.name}`);
  if (avatarPaths.length > 0) {
    const { error: avatarRemovalError } = await supabaseAdmin.storage
      .from("avatars")
      .remove(avatarPaths);
    if (avatarRemovalError) {
      console.error("avatars cleanup failed", avatarRemovalError.message);
      return { ok: false, error: deletionError };
    }
  }

  const { error: authError } = await supabaseAdmin.auth.admin.deleteUser(userId);
  if (authError) {
    console.error("deleteUser failed", authError.message);
    return { ok: false, error: deletionError };
  }
  return { ok: true };
}
