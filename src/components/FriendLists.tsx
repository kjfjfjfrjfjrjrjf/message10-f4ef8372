import { useEffect, useMemo, useState } from "react";
import { Check, ListPlus, Pencil, Plus, Trash2, UserRoundMinus } from "lucide-react";
import { UserAvatar } from "@/components/UserAvatar";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  addFriendToList,
  createFriendList,
  deleteFriendList,
  filterFriendsByList,
  MAX_FRIEND_LIST_NAME_LENGTH,
  MAX_FRIEND_LISTS,
  normalizeFriendListName,
  readFriendLists,
  removeFriendFromList,
  renameFriendList,
  saveFriendLists,
  type FriendList,
} from "@/lib/friend-lists";

export type FriendListProfile = {
  id: string;
  display_name: string;
  avatar_path?: string | null;
};

export type FriendListsProps = {
  userId: string;
  friends: readonly FriendListProfile[];
  /** Called with the currently visible friend rows (all friends when no list is selected). */
  onListChange?: (friends: FriendListProfile[]) => void;
};

type DialogMode =
  { kind: "create" } | { kind: "rename"; listId: string } | { kind: "delete"; listId: string };

const ALL_FRIENDS_VALUE = "__all_friend_lists__";
const EMPTY_LISTS: FriendList[] = [];

export function FriendLists({ userId, friends, onListChange }: FriendListsProps) {
  const [ownerId, setOwnerId] = useState("");
  const [lists, setLists] = useState<FriendList[]>(EMPTY_LISTS);
  const [selectedListId, setSelectedListId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<DialogMode | null>(null);
  const [dialogName, setDialogName] = useState("");
  const [dialogError, setDialogError] = useState("");
  const [storageWarning, setStorageWarning] = useState(false);
  const [friendToAdd, setFriendToAdd] = useState("");

  useEffect(() => {
    setOwnerId(userId);
    setLists(readFriendLists(userId));
    setSelectedListId(null);
    setDialog(null);
    setFriendToAdd("");
    setStorageWarning(false);
  }, [userId]);

  const currentLists = ownerId === userId ? lists : EMPTY_LISTS;
  const activeList = currentLists.find((list) => list.id === selectedListId) ?? null;
  const visibleFriends = useMemo(
    () => filterFriendsByList(friends, currentLists, activeList?.id ?? null),
    [friends, currentLists, activeList?.id],
  );

  useEffect(() => {
    if (ownerId === userId) onListChange?.(visibleFriends);
  }, [ownerId, userId, visibleFriends, onListChange]);

  function commit(next: FriendList[]) {
    setLists(next);
    setStorageWarning(!saveFriendLists(userId, next));
  }

  function openDialog(mode: DialogMode) {
    setDialog(mode);
    setDialogName(
      mode.kind === "rename"
        ? (currentLists.find((item) => item.id === mode.listId)?.name ?? "")
        : "",
    );
    setDialogError("");
  }

  function submitDialog(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!dialog) return;

    if (dialog.kind === "delete") {
      const next = deleteFriendList(currentLists, dialog.listId);
      commit(next);
      if (selectedListId === dialog.listId) setSelectedListId(null);
      setFriendToAdd("");
      setDialog(null);
      return;
    }

    const cleanName = normalizeFriendListName(dialogName);
    if (!cleanName) {
      setDialogError(
        dialogName.trim().length > MAX_FRIEND_LIST_NAME_LENGTH
          ? `名前は${MAX_FRIEND_LIST_NAME_LENGTH}文字以内で入力してください。`
          : "リスト名を入力してください。",
      );
      return;
    }

    if (dialog.kind === "create") {
      if (currentLists.length >= MAX_FRIEND_LISTS) {
        setDialogError(`リストは最大${MAX_FRIEND_LISTS}個まで作成できます。`);
        return;
      }
      const next = createFriendList(currentLists, cleanName);
      const created = next[next.length - 1];
      if (next.length === currentLists.length || !created) {
        setDialogError("リストを作成できませんでした。別の名前をお試しください。");
        return;
      }
      commit(next);
      setSelectedListId(created.id);
      setFriendToAdd("");
    } else {
      commit(renameFriendList(currentLists, dialog.listId, cleanName));
    }
    setDialog(null);
  }

  function addSelectedFriend() {
    if (!activeList || !friendToAdd) return;
    const next = addFriendToList(
      currentLists,
      activeList.id,
      friendToAdd,
      friends.map((friend) => friend.id),
    );
    if (next !== currentLists) commit(next);
    setFriendToAdd("");
  }

  const addableFriends = activeList
    ? friends.filter((friend) => !activeList.friendIds.includes(friend.id))
    : [];
  const dialogTitle =
    dialog?.kind === "create"
      ? "友だちリストを作成"
      : dialog?.kind === "rename"
        ? "リスト名を変更"
        : "リストを削除";

  return (
    <section aria-label="自分用友だちリスト" className="rounded-2xl bg-card p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-bold">
            <ListPlus className="h-5 w-5" aria-hidden="true" />
            自分用の友だちリスト
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            リストはこの端末のブラウザーにのみ保存され、他の端末とは共有されません。
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => openDialog({ kind: "create" })}
          disabled={!userId || currentLists.length >= MAX_FRIEND_LISTS}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          リストを作成
        </Button>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Select
          value={activeList?.id ?? ALL_FRIENDS_VALUE}
          onValueChange={(value) => {
            setSelectedListId(value === ALL_FRIENDS_VALUE ? null : value);
            setFriendToAdd("");
          }}
        >
          <SelectTrigger
            aria-label="表示する友だちリストを選択"
            className="min-w-52 flex-1 sm:flex-none sm:w-72"
          >
            <SelectValue placeholder="すべての友だち" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL_FRIENDS_VALUE}>すべての友だち</SelectItem>
            {currentLists.map((list) => (
              <SelectItem key={list.id} value={list.id}>
                {list.name}（{list.friendIds.length}人）
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {activeList && (
          <>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => openDialog({ kind: "rename", listId: activeList.id })}
              aria-label={`${activeList.name}の名前を変更`}
            >
              <Pencil className="h-4 w-4" aria-hidden="true" />
              名前変更
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => openDialog({ kind: "delete", listId: activeList.id })}
              aria-label={`${activeList.name}を削除`}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              削除
            </Button>
          </>
        )}
      </div>

      {activeList ? (
        <div className="mt-4 grid gap-3">
          <div className="flex flex-col gap-2 sm:flex-row">
            <Select
              value={friendToAdd}
              onValueChange={setFriendToAdd}
              disabled={!addableFriends.length}
            >
              <SelectTrigger aria-label="追加する友だちを選択" className="flex-1">
                <SelectValue
                  placeholder={
                    addableFriends.length ? "友だちを選択" : "追加できる友だちはいません"
                  }
                />
              </SelectTrigger>
              <SelectContent>
                {addableFriends.map((friend) => (
                  <SelectItem key={friend.id} value={friend.id}>
                    {friend.display_name || friend.id}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              type="button"
              onClick={addSelectedFriend}
              disabled={!friendToAdd || !addableFriends.length}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              リストに追加
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">このリストに登録済みの友だち</p>
          {visibleFriends.length ? (
            <ul className="divide-y rounded-xl border">
              {visibleFriends.map((friend) => (
                <li key={friend.id} className="flex min-w-0 items-center gap-3 px-3 py-2">
                  <UserAvatar
                    userId={friend.id}
                    name={friend.display_name || friend.id}
                    path={friend.avatar_path}
                    className="h-9 w-9 text-sm"
                  />
                  <span className="min-w-0 flex-1 truncate font-medium">
                    {friend.display_name || friend.id}
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      commit(removeFriendFromList(currentLists, activeList.id, friend.id))
                    }
                    aria-label={`${friend.display_name || friend.id}をリストから除外`}
                  >
                    <UserRoundMinus className="h-4 w-4" aria-hidden="true" />
                    除外
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-xl border border-dashed p-4 text-center text-sm text-muted-foreground">
              まだ友だちが登録されていません。
            </p>
          )}
        </div>
      ) : (
        <div className="mt-4">
          {visibleFriends.length ? (
            <ul className="flex flex-wrap gap-2" aria-label="すべての友だち">
              {visibleFriends.map((friend) => (
                <li
                  key={friend.id}
                  className="flex items-center gap-2 rounded-full bg-muted px-3 py-1.5"
                >
                  <UserAvatar
                    userId={friend.id}
                    name={friend.display_name || friend.id}
                    path={friend.avatar_path}
                    className="h-7 w-7 text-xs"
                  />
                  <span className="max-w-48 truncate text-sm">
                    {friend.display_name || friend.id}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">表示できる友だちはいません。</p>
          )}
        </div>
      )}

      {storageWarning && (
        <p className="mt-3 text-sm text-destructive" role="status">
          この端末のブラウザーに保存できませんでした。ブラウザーのストレージ設定をご確認ください。
        </p>
      )}

      <Dialog open={dialog !== null} onOpenChange={(open) => !open && setDialog(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{dialogTitle}</DialogTitle>
            <DialogDescription>
              {dialog?.kind === "delete"
                ? "このリストと登録内容を削除します。この操作は取り消せません。"
                : "リスト名は1〜60文字で入力してください。"}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submitDialog} className="grid gap-4">
            {dialog?.kind === "delete" ? (
              <p className="text-sm">
                「{currentLists.find((list) => list.id === dialog.listId)?.name ?? "このリスト"}
                」を削除しますか？
              </p>
            ) : (
              <div className="grid gap-2">
                <label htmlFor="friend-list-name" className="text-sm font-medium">
                  リスト名
                </label>
                <Input
                  id="friend-list-name"
                  autoFocus
                  maxLength={MAX_FRIEND_LIST_NAME_LENGTH + 1}
                  value={dialogName}
                  onChange={(event) => {
                    setDialogName(event.target.value);
                    setDialogError("");
                  }}
                  placeholder="例：よく話す友だち"
                />
              </div>
            )}
            {dialogError && (
              <p className="text-sm text-destructive" role="alert">
                {dialogError}
              </p>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialog(null)}>
                キャンセル
              </Button>
              <Button type="submit" variant={dialog?.kind === "delete" ? "destructive" : "default"}>
                {dialog?.kind === "delete" ? "削除する" : "保存"}
                {dialog?.kind !== "delete" && <Check className="h-4 w-4" aria-hidden="true" />}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  );
}
