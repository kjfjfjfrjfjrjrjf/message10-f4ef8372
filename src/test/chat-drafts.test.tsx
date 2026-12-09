import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useChatDraft } from "@/hooks/use-chat-draft";

beforeEach(() => {
  localStorage.clear();
});

describe("useChatDraft", () => {
  it("restores a saved draft on the first render without erasing it", () => {
    localStorage.setItem("draft", "送信前の文章");

    const { result } = renderHook(() => useChatDraft("draft"));

    expect(result.current[0]).toBe("送信前の文章");
    expect(localStorage.getItem("draft")).toBe("送信前の文章");
  });

  it("saves edits and removes the draft after it is cleared", () => {
    const { result } = renderHook(() => useChatDraft("draft"));

    act(() => result.current[1]("新しい文章"));
    expect(localStorage.getItem("draft")).toBe("新しい文章");

    act(() => result.current[1](""));
    expect(localStorage.getItem("draft")).toBeNull();
  });
});
