import type { QueryClient } from "@tanstack/react-query";

/** Clears user-scoped data at authentication boundaries without disrupting token refreshes. */
export function createAuthQueryCacheGuard(queryClient: Pick<QueryClient, "clear">) {
  let currentUserId: string | null | undefined;

  return (event: string, userId: string | null) => {
    const identityChanged = currentUserId !== undefined && currentUserId !== userId;
    if (event === "SIGNED_OUT" || event === "SIGNED_IN" || identityChanged) {
      queryClient.clear();
    }
    currentUserId = userId;
  };
}
