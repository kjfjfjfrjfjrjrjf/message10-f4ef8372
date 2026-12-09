import { describe, expect, it } from "vitest";
import { parseFriendCodeFromQr } from "@/lib/friend-add";

describe("parseFriendCodeFromQr", () => {
  it("accepts a plain 10-digit friend ID", () => {
    expect(parseFriendCodeFromQr("0123456789")).toBe("0123456789");
  });

  it("accepts a plain 15-digit friend ID", () => {
    expect(parseFriendCodeFromQr("123456789012345")).toBe("123456789012345");
  });

  it("normalizes full-width digits and the displayed separators", () => {
    expect(parseFriendCodeFromQr("０１２-３４５-６７８９")).toBe("0123456789");
    expect(parseFriendCodeFromQr("１２３４５-６７８９０-１２３４５")).toBe("123456789012345");
  });

  it("extracts only the ID from an /add invitation URL", () => {
    expect(parseFriendCodeFromQr("https://example.test/add/0123456789")).toBe("0123456789");
    expect(parseFriendCodeFromQr("https://example.test/add/123456789012345")).toBe(
      "123456789012345",
    );
  });

  it("rejects unrelated URLs and malformed IDs", () => {
    expect(parseFriendCodeFromQr("https://example.test/profile/0123456789")).toBeNull();
    expect(parseFriendCodeFromQr("123456789")).toBeNull();
    expect(parseFriendCodeFromQr("https://example.test/add/01234x6789")).toBeNull();
  });
});
