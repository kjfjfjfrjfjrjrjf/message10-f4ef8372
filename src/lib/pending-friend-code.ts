import { PENDING_CODE_KEY } from "@/lib/data";

export function clearPendingFriendCodeAfterSuccess(
  code: string,
  failed: boolean,
  pendingStorage: Pick<Storage, "getItem" | "removeItem"> = localStorage,
) {
  if (!failed && pendingStorage.getItem(PENDING_CODE_KEY) === code) {
    pendingStorage.removeItem(PENDING_CODE_KEY);
  }
}
