import { afterEach, describe, expect, it, vi } from "vitest";
import { scrollChatToEndAfterRender } from "@/lib/chat-scroll";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("scrollChatToEndAfterRender", () => {
  it("scrolls after the next frame and marks the conversation as at the bottom", () => {
    let frame: FrameRequestCallback | undefined;
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
      frame = callback;
      return 1;
    });
    const element = { scrollIntoView: vi.fn() };
    const onScrolled = vi.fn();

    scrollChatToEndAfterRender(element, onScrolled);

    expect(element.scrollIntoView).not.toHaveBeenCalled();
    expect(onScrolled).not.toHaveBeenCalled();
    frame?.(0);
    expect(element.scrollIntoView).toHaveBeenCalledWith({ behavior: "smooth" });
    expect(onScrolled).toHaveBeenCalledOnce();
  });

  it("still updates bottom state if the message list has no end element", () => {
    let frame: FrameRequestCallback | undefined;
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
      frame = callback;
      return 1;
    });
    const onScrolled = vi.fn();

    scrollChatToEndAfterRender(null, onScrolled);
    frame?.(0);

    expect(onScrolled).toHaveBeenCalledOnce();
  });
});
