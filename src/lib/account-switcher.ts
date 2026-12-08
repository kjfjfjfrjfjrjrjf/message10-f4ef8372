import { supabase } from "@/integrations/supabase/client";
import { forgetAccount, type SavedAccount } from "@/lib/accounts";

const INVALID_SESSION_ERROR_CODES = new Set([
  "refresh_token_not_found",
  "refresh_token_already_used",
  "session_expired",
  "session_not_found",
]);

/** Switches to a saved account and removes credentials only when the session is definitively invalid. */
export async function switchToAccount(a: SavedAccount): Promise<boolean> {
  const { data, error } = await supabase.auth.setSession({
    access_token: a.accessToken,
    refresh_token: a.refreshToken,
  });
  if (error) {
    if (error.code && INVALID_SESSION_ERROR_CODES.has(error.code)) forgetAccount(a.id);
    return false;
  }
  if (!data.session || data.session.user.id !== a.id) {
    try {
      await supabase.auth.signOut({ scope: "local" });
    } catch {
      // Do not navigate into the wrong account if cleanup itself fails.
    }
    return false;
  }
  window.location.assign("/chats");
  return true;
}
