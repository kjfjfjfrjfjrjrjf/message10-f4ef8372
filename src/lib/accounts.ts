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

function isSavedAccount(value: unknown): value is SavedAccount {
  if (!value || typeof value !== "object") return false;
  const account = value as Partial<SavedAccount>;
  return (
    typeof account.id === "string" &&
    account.id.length > 0 &&
    (account.email === null || typeof account.email === "string") &&
    typeof account.name === "string" &&
    typeof account.accessToken === "string" &&
    account.accessToken.length > 0 &&
    typeof account.refreshToken === "string" &&
    account.refreshToken.length > 0
  );
}

export function readAccounts(): SavedAccount[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]") as unknown;
    return Array.isArray(raw) ? raw.filter(isSavedAccount).slice(-MAX_ACCOUNTS) : [];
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
  const onStorage = (event: StorageEvent) => {
    if (event.key === KEY || event.key === null) cb();
  };
  window.addEventListener("soratalk-accounts", cb);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener("soratalk-accounts", cb);
    window.removeEventListener("storage", onStorage);
  };
}
