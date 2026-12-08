import { describe, expect, it, vi } from "vitest";
import {
  MAX_ACCOUNTS,
  onAccountsChange,
  readAccounts,
  removeAccount,
  upsertAccount,
  type SavedAccount,
} from "@/lib/accounts";
import { watchOnline } from "@/lib/presence";

const acct = (id: string, refreshToken = "r", name = id): SavedAccount => ({
  id,
  email: `${id}@example.com`,
  name,
  accessToken: "a",
  refreshToken,
});

describe("Accounts saved on one device", () => {
  it("keeps several accounts and refreshes the keys of one already saved", () => {
    let list = upsertAccount(upsertAccount([], acct("a")), acct("b"));
    expect(list.map((x) => x.id)).toEqual(["a", "b"]);
    list = upsertAccount(list, acct("a", "newer", ""));
    expect(list).toHaveLength(2);
    expect(list[0]).toMatchObject({ refreshToken: "newer", name: "a" });
  });
  it("removes only the chosen account and caps the list", () => {
    expect(removeAccount([acct("a"), acct("b")], "a").map((x) => x.id)).toEqual(["b"]);
    let list: SavedAccount[] = [];
    for (let i = 0; i < MAX_ACCOUNTS + 2; i++) list = upsertAccount(list, acct(`u${i}`));
    expect(list).toHaveLength(MAX_ACCOUNTS);
  });

  it("ignores incomplete saved credentials", () => {
    localStorage.setItem(
      "soratalk-accounts",
      JSON.stringify([acct("valid"), { id: "missing-access", refreshToken: "r" }]),
    );
    expect(readAccounts()).toEqual([acct("valid")]);
    localStorage.removeItem("soratalk-accounts");
  });

  it("notifies account-list subscribers when another tab changes storage", () => {
    const changed = vi.fn();
    const stop = onAccountsChange(changed);
    window.dispatchEvent(new StorageEvent("storage", { key: "soratalk-accounts" }));
    expect(changed).toHaveBeenCalledOnce();
    stop();
  });
});

describe("Online only while the site is in front", () => {
  it("goes offline when the tab is hidden or closed and online when it comes back", () => {
    const doc = Object.assign(new EventTarget(), {
      visibilityState: "visible" as DocumentVisibilityState,
    });
    const win = new EventTarget();
    const on = vi.fn(),
      off = vi.fn();
    const stop = watchOnline(doc as never, win as never, on, off);
    doc.visibilityState = "hidden";
    doc.dispatchEvent(new Event("visibilitychange"));
    expect(off).toHaveBeenCalledTimes(1);
    doc.visibilityState = "visible";
    doc.dispatchEvent(new Event("visibilitychange"));
    expect(on).toHaveBeenCalledTimes(1);
    win.dispatchEvent(new Event("pagehide"));
    expect(off).toHaveBeenCalledTimes(2);
    stop();
    doc.dispatchEvent(new Event("visibilitychange"));
    expect(on).toHaveBeenCalledTimes(1);
  });
});
