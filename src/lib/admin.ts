import { z } from "zod";

export const setAdminSchema = z.object({ userId: z.string().uuid(), admin: z.boolean() });
export type AdminActionResult = { ok: true } | { ok: false; error: string };

/** The number that opens the admin screen: 4-12 digits, never 10 (that length is a friend code). */
export const entryCodeSchema = z
  .string()
  .regex(/^\d{4,12}$/)
  .refine((c) => c.length !== 10);
export const changeCodeSchema = z.object({
  newCode: entryCodeSchema,
  changePassword: z.string().min(1).max(100),
});
export const checkCodeSchema = z.object({ code: z.string().max(20) });

/** "3時間前"-style text for how long ago an account last signed in. */
export function lastSignInAgo(at: string | null, now: number = Date.now()): string {
  if (!at) return "まだログインしていません";
  const mins = Math.floor(Math.max(0, now - new Date(at).getTime()) / 60000);
  if (mins < 1) return "たった今";
  if (mins < 60) return `${mins}分前`;
  const hours = Math.floor(mins / 60);
  if (hours < 48) return `${hours}時間前`;
  return `${Math.floor(hours / 24)}日前`;
}
