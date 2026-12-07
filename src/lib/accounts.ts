/** Accounts saved on this device so the user can switch between them without typing a password again. */
export type SavedAccount = {
  id: string;
  email: string | null;
  name: string;
  accessToken: string;
  refreshToken: string;
};
type SessionLike = {
  access_token: string;
  refresh_token: string;
  user: { id: string; email?: string | undefined; user_metadata?: Record<string, unknown> };
};

const KEY = "soratalk-accounts";
export const MAX_ACCOUNTS = 5;

/** Adds or refreshes one account; the newest sign-in keys replace the old ones, and a known name is kept. */
export function upsertAccount(list: SavedAccount[], next: SavedAccount): SavedAccount[] {
  const old = list.find((a) => a.id === next.id);
  if (!old) return [...list, next].slice(-MAX_ACCOUNTS);
  return list.map((a) => (a.id === next.id ? { ...next, name: next.name || old.name } : a));
}

export function removeAccount(list: SavedAccount[], id: string): SavedAccount[] {
  return list.filter((a) => a.id !== id);
}

export function readAccounts(): SavedAccount[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]") as unknown;
    return Array.isArray(raw)
      ? (raw as SavedAccount[]).filter(
          (a) => a && typeof a.id === "string" && typeof a.refreshToken === "string",
        )
      : [];
  } catch {
    return [];
  }
}

function write(list: SavedAccount[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
    window.dispatchEvent(new Event("soratalk-accounts"));
  } catch {
    /* storage unavailable */
  }
}

/** Keeps the signed-in account's saved keys current (called on sign-in and whenever they are renewed). */
export function rememberSession(s: SessionLike) {
  const meta = s.user.user_metadata?.["display_name"];
  write(
    upsertAccount(readAccounts(), {
      id: s.user.id,
      email: s.user.email ?? null,
      name: typeof meta === "string" ? meta : "",
      accessToken: s.access_token,
      refreshToken: s.refresh_token,
    }),
  );
}

export function renameAccount(id: string, name: string) {
  const list = readAccounts();
  if (list.some((a) => a.id === id && a.name !== name))
    write(list.map((a) => (a.id === id ? { ...a, name } : a)));
}

export function forgetAccount(id: string) {
  write(removeAccount(readAccounts(), id));
}

export function onAccountsChange(cb: () => void) {
  window.addEventListener("soratalk-accounts", cb);
  return () => window.removeEventListener("soratalk-accounts", cb);
}
