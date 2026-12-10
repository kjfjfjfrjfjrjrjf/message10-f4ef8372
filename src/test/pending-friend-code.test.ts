import { beforeEach, describe, expect, it } from "vitest";
import { clearPendingFriendCodeAfterSuccess } from "@/lib/pending-friend-code";
import { PENDING_CODE_KEY } from "@/lib/data";

describe("pending friend invitation code", () => {
  beforeEach(() => {
    localStorage.removeItem(PENDING_CODE_KEY);
  });

  it("retains the code when sending the friend request fails", () => {
    localStorage.setItem(PENDING_CODE_KEY, "0123456789");

    clearPendingFriendCodeAfterSuccess("0123456789", true);

    expect(localStorage.getItem(PENDING_CODE_KEY)).toBe("0123456789");
  });

  it("removes the code after success only if it is still the submitted code", () => {
    localStorage.setItem(PENDING_CODE_KEY, "0123456789");
    clearPendingFriendCodeAfterSuccess("0123456789", false);
    expect(localStorage.getItem(PENDING_CODE_KEY)).toBeNull();

    localStorage.setItem(PENDING_CODE_KEY, "0123456789");
    localStorage.setItem(PENDING_CODE_KEY, "9876543210");
    clearPendingFriendCodeAfterSuccess("0123456789", false);
    expect(localStorage.getItem(PENDING_CODE_KEY)).toBe("9876543210");
  });

  it("clears a successful 15-digit invite after login", () => {
    localStorage.setItem(PENDING_CODE_KEY, "123456789012345");
    clearPendingFriendCodeAfterSuccess("123456789012345", false);
    expect(localStorage.getItem(PENDING_CODE_KEY)).toBeNull();
  });
});
