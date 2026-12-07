import { createElement } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FriendLists } from "@/components/FriendLists";
import {
  addFriendToList,
  createFriendList,
  deleteFriendList,
  filterFriendsByList,
  MAX_FRIEND_LISTS,
  readFriendLists,
  removeFriendFromList,
  renameFriendList,
  saveFriendLists,
  sanitizeFriendLists,
  type FriendList,
} from "@/lib/friend-lists";

vi.mock("@/components/UserAvatar", () => ({ UserAvatar: () => null }));

const friends = [
  { id: "friend-a", display_name: "あおい", avatar_path: "avatars/a.png" },
  { id: "friend-b", display_name: "かえで" },
  { id: "friend-c", display_name: "みな" },
];

beforeEach(() => {
  localStorage.clear();
  if (!HTMLElement.prototype.scrollIntoView) {
    HTMLElement.prototype.scrollIntoView = vi.fn();
  }
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("friend list pure functions", () => {
  it("creates, renames, removes, and deletes lists without mutating previous values", () => {
    const empty: FriendList[] = [];
    const first = createFriendList(empty, "  よく話す友だち  ", "list-a");
    expect(empty).toEqual([]);
    expect(first).toEqual([{ id: "list-a", name: "よく話す友だち", friendIds: [] }]);

    const added = addFriendToList(first, "list-a", "friend-a", ["friend-a", "friend-b"]);
    expect(added[0]?.friendIds).toEqual(["friend-a"]);
    expect(addFriendToList(added, "list-a", "not-a-friend", ["friend-a"])[0]?.friendIds).toEqual([
      "friend-a",
    ]);
    expect(addFriendToList(added, "list-a", "friend-a", ["friend-a"])[0]?.friendIds).toEqual([
      "friend-a",
    ]);

    const renamed = renameFriendList(added, "list-a", "家族");
    expect(renamed[0]?.name).toBe("家族");
    expect(removeFriendFromList(renamed, "list-a", "friend-a")[0]?.friendIds).toEqual([]);
    expect(deleteFriendList(renamed, "list-a")).toEqual([]);
  });

  it("rejects blank/oversized names and enforces the list limit", () => {
    expect(createFriendList([], " \t ", "x")).toEqual([]);
    expect(createFriendList([], "あ".repeat(61), "x")).toEqual([]);
    const atLimit = Array.from({ length: MAX_FRIEND_LISTS }, (_, index) => ({
      id: `list-${index}`,
      name: `リスト${index}`,
      friendIds: [],
    }));
    expect(createFriendList(atLimit, "上限超過", "extra")).toHaveLength(MAX_FRIEND_LISTS);
    expect(renameFriendList(atLimit, "list-0", "   ")[0]?.name).toBe("リスト0");
  });

  it("filters to a selected list and shows all friends when no list is selected", () => {
    const lists = addFriendToList(
      addFriendToList(createFriendList([], "仕事", "work"), "work", "friend-a", ["friend-a"]),
      "work",
      "friend-c",
      ["friend-c"],
    );
    expect(filterFriendsByList(friends, lists, "work").map((friend) => friend.id)).toEqual([
      "friend-a",
      "friend-c",
    ]);
    expect(filterFriendsByList(friends, lists, null)).toEqual(friends);
    expect(filterFriendsByList(friends, lists, "missing")).toEqual(friends);
  });

  it("sanitizes malformed records, duplicate identifiers, and invalid member IDs", () => {
    expect(
      sanitizeFriendLists([
        { id: "one", name: " 有効 ", friendIds: ["a", "a", 4, ""] },
        { id: "one", name: "重複", friendIds: [] },
        { id: "bad", name: "  ", friendIds: [] },
        null,
      ]),
    ).toEqual([{ id: "one", name: "有効", friendIds: ["a"] }]);
  });
});

describe("friend list local storage", () => {
  it("persists data under an account-specific key and isolates accounts", () => {
    const alice = createFriendList([], "Aliceのリスト", "alice-list");
    const bob = createFriendList([], "Bobのリスト", "bob-list");
    expect(saveFriendLists("alice", alice)).toBe(true);
    expect(saveFriendLists("bob", bob)).toBe(true);
    expect(readFriendLists("alice")).toEqual(alice);
    expect(readFriendLists("bob")).toEqual(bob);
    expect(readFriendLists("charlie")).toEqual([]);
    expect(localStorage.length).toBe(2);
  });

  it("recovers from corrupt JSON and invalid stored data", () => {
    const key = "soratalk-friend-lists:v1:0075007300650072";
    localStorage.setItem(key, "{not json");
    expect(readFriendLists("user")).toEqual([]);
    localStorage.setItem(key, JSON.stringify({ lists: "wrong-shape" }));
    expect(readFriendLists("user")).toEqual([]);
    localStorage.setItem(
      key,
      JSON.stringify([{ id: "ok", name: "有効", friendIds: ["friend-a"] }, { id: 4 }]),
    );
    expect(readFriendLists("user")).toEqual([{ id: "ok", name: "有効", friendIds: ["friend-a"] }]);
  });

  it("does not throw when storage access fails", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(readFriendLists("user")).toEqual([]);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota exceeded");
    });
    expect(saveFriendLists("user", [])).toBe(false);
  });
});

describe("FriendLists component", () => {
  it("creates, renames, filters, and deletes a list through the Japanese UI", async () => {
    const onListChange = vi.fn();
    render(createElement(FriendLists, { userId: "ui-user", friends, onListChange }));

    fireEvent.click(screen.getByRole("button", { name: "リストを作成" }));
    fireEvent.change(screen.getByLabelText("リスト名"), { target: { value: "親しい人" } });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));

    await waitFor(() => expect(readFriendLists("ui-user")).toHaveLength(1));
    expect(readFriendLists("ui-user")[0]?.name).toBe("親しい人");

    fireEvent.click(screen.getByRole("combobox", { name: "表示する友だちリストを選択" }));
    fireEvent.click(await screen.findByRole("option", { name: "親しい人（0人）" }));
    await waitFor(() => expect(onListChange).toHaveBeenLastCalledWith([]));

    fireEvent.click(screen.getByRole("button", { name: "親しい人の名前を変更" }));
    fireEvent.change(screen.getByLabelText("リスト名"), { target: { value: "家族" } });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() => expect(readFriendLists("ui-user")[0]?.name).toBe("家族"));

    fireEvent.click(screen.getByRole("button", { name: "家族を削除" }));
    fireEvent.click(screen.getByRole("button", { name: "削除する" }));
    await waitFor(() => expect(readFriendLists("ui-user")).toEqual([]));
  });

  it("saves membership changes only for friends still present in the supplied friends", async () => {
    render(createElement(FriendLists, { userId: "membership-user", friends }));
    fireEvent.click(screen.getByRole("button", { name: "リストを作成" }));
    fireEvent.change(screen.getByLabelText("リスト名"), { target: { value: "仲良し" } });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() => expect(readFriendLists("membership-user")).toHaveLength(1));

    fireEvent.click(screen.getByRole("combobox", { name: "追加する友だちを選択" }));
    fireEvent.click(await screen.findByRole("option", { name: "あおい" }));
    fireEvent.click(screen.getByRole("button", { name: "リストに追加" }));
    await waitFor(() =>
      expect(readFriendLists("membership-user")[0]?.friendIds).toEqual(["friend-a"]),
    );

    const listId = readFriendLists("membership-user")[0]!.id;
    expect(
      addFriendToList(
        readFriendLists("membership-user"),
        listId,
        "departed-friend",
        friends.map((f) => f.id),
      )[0]?.friendIds,
    ).toEqual(["friend-a"]);
  });
});
