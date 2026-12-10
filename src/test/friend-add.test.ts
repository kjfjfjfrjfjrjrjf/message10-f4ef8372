import { describe, expect, it } from "vitest";
import {
  normalizeFriendCodeInput,
  parseFriendCodeFromQr,
  parseFriendCodeInput,
} from "@/lib/friend-add";

describe("normalizeFriendCodeInput", () => {
  it("normalizes full-width and hyphenated 15-digit codes for mobile paste", () => {
    expect(normalizeFriendCodeInput("１２３４５-６７８９０-１２３４５")).toBe("123456789012345");
  });

  it("keeps all digits so callers can reject overlong codes instead of truncating them", () => {
    expect(normalizeFriendCodeInput("1234567890123456")).toBe("1234567890123456");
  });
});

describe("parseFriendCodeFromQr", () => {
  it("accepts a plain 10-digit friend ID", () => {
    expect(parseFriendCodeFromQr("0123456789")).toBe("0123456789");
  });

  describe("parseFriendCodeInput", () => {
    it("accepts digit-only friend IDs and same-origin invitation links", () => {
      expect(parseFriendCodeInput("１２３４５-６７８９０-１２３４５", "https://app.example")).toBe(
        "123456789012345",
      );
      expect(
        parseFriendCodeInput("https://app.example/add/123456789012345", "https://app.example"),
      ).toBe("123456789012345");
    });

    it("does not salvage IDs from foreign or malformed URLs", () => {
      expect(
        parseFriendCodeInput("https://evil.example/add/123456789012345", "https://app.example"),
      ).toBeNull();
      expect(parseFriendCodeInput("javascript:123456789012345", "https://app.example")).toBeNull();
      expect(parseFriendCodeInput("friend id: 123456789012345", "https://app.example")).toBeNull();
      expect(parseFriendCodeInput("/add/123456789012345", "https://app.example")).toBeNull();
    });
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

  it("accepts invitation URLs only from the configured app origin", () => {
    expect(
      parseFriendCodeFromQr("https://app.example/add/123456789012345", "https://app.example"),
    ).toBe("123456789012345");
    expect(
      parseFriendCodeFromQr("https://evil.example/add/123456789012345", "https://app.example"),
    ).toBeNull();
    expect(
      parseFriendCodeFromQr(
        "https://app.example.evil.test/add/123456789012345",
        "https://app.example",
      ),
    ).toBeNull();
    expect(
      parseFriendCodeFromQr(
        "https://app.example/add/123456789012345?redirect=https://evil.example",
        "https://app.example",
      ),
    ).toBeNull();
  });
});
