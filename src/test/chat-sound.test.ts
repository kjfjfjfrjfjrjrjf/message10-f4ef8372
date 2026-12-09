import { beforeEach, describe, expect, it } from "vitest";
import { getChatSound, saveChatSound } from "@/lib/sound";

describe("per-chat notification sounds", () => {
  beforeEach(() => localStorage.clear());

  it("defaults to the standard sound and stores choices separately by user and conversation", () => {
    expect(getChatSound("user-a", "friend:alice")).toBe("default");
    saveChatSound("user-a", "friend:alice", "bright");
    saveChatSound("user-a", "group:team", "off");
    saveChatSound("user-b", "friend:alice", "soft");

    expect(getChatSound("user-a", "friend:alice")).toBe("bright");
    expect(getChatSound("user-a", "group:team")).toBe("off");
    expect(getChatSound("user-b", "friend:alice")).toBe("soft");
  });

  it("falls back to the standard choice for an unknown stored value", () => {
    localStorage.setItem("soratalk-chat-sound:user-a:friend%3Aalice", "unexpected");
    expect(getChatSound("user-a", "friend:alice")).toBe("default");
  });
});
