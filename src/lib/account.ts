import { z } from "zod";

/** The word the user must type to confirm deleting their account for good. */
export const DELETE_CONFIRM_WORD = "削除";
export const deleteAccountSchema = z.object({ confirm: z.literal(DELETE_CONFIRM_WORD) });
export type DeleteAccountResult = { ok: true } | { ok: false; error: string };
