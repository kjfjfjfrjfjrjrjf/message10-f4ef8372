import { describe, expect, it } from "vitest";
import { authEmailErrorMessage, isAuthEmailRateLimited } from "@/lib/auth-email";

describe("authentication email delivery errors", () => {
  it("recognizes HTTP rate limits and provider cooldown messages", () => {
    expect(isAuthEmailRateLimited(429, "Too many requests")).toBe(true);
    expect(isAuthEmailRateLimited(400, "Email rate limit exceeded")).toBe(true);
    expect(isAuthEmailRateLimited(400, "For security purposes, try again after 60 seconds")).toBe(
      true,
    );
  });

  it("shows a specific wait message for rate limits and a retry message otherwise", () => {
    expect(authEmailErrorMessage(429, "Too many requests")).toContain("少し待って");
    expect(authEmailErrorMessage(500, "Service unavailable")).toContain("通信を確認");
  });
});
