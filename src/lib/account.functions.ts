import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { deleteAccountSchema, type DeleteAccountResult } from "./account";
import { deleteAccountAs } from "./account.server";

/** Deletes the signed-in caller's own account for good; the confirmation word is checked on the server too. */
export const deleteMyAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => deleteAccountSchema.parse(d))
  .handler(async ({ context }): Promise<DeleteAccountResult> => deleteAccountAs(context.userId));
