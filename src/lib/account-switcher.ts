import { supabase } from "@/integrations/supabase/client";
import { forgetAccount, type SavedAccount } from "@/lib/accounts";

/** Switches to a saved account and removes invalid saved credentials. */
export async function switchToAccount(a: SavedAccount): Promise<boolean> {
  const { error } = await supabase.auth.setSession({
    access_token: a.accessToken,
    refresh_token: a.refreshToken,
  });
  if (error) {
    forgetAccount(a.id);
    return false;
  }
  window.location.assign("/chats");
  return true;
}
