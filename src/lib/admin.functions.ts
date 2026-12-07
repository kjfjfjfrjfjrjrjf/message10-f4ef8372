import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { changeCodeSchema, checkCodeSchema, setAdminSchema, type AdminActionResult } from "./admin";
import {
  changeEntryCodeAs,
  getEntryCode,
  opensAdminScreen,
  setAdminAs,
  isAdmin,
  listAccounts,
  type AdminAccount,
} from "./admin.server";

/** Returns the account list only when the signed-in caller has the admin role (checked on the server). */
export const getAdminAccounts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(
    async ({
      context,
    }): Promise<{ allowed: boolean; accounts: AdminAccount[]; entryCode: string | null }> => {
      if (!(await isAdmin(context.userId)))
        return { allowed: false, accounts: [], entryCode: null };
      return { allowed: true, accounts: await listAccounts(), entryCode: await getEntryCode() };
    },
  );

/** Gives or removes admin-screen access for an account; the caller's admin role is checked on the server. */
export const setAccountAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => setAdminSchema.parse(d))
  .handler(async ({ context, data }): Promise<AdminActionResult> =>
    setAdminAs(context.userId, data.userId, data.admin),
  );

/** Tells the friend-code box whether the typed number opens the admin screen: yes only for admins. Not a gate: the screen checks the admin role itself. */
export const checkAdminCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => checkCodeSchema.parse(d))
  .handler(async ({ context, data }): Promise<{ match: boolean }> => ({
    match: await opensAdminScreen(context.userId, data.code),
  }));

/** Changes the number that opens the admin screen; needs the admin role and the change password. */
export const changeAdminCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => changeCodeSchema.parse(d))
  .handler(async ({ context, data }): Promise<AdminActionResult> =>
    changeEntryCodeAs(context.userId, data.newCode, data.changePassword),
  );
