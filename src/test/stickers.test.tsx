import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import {
  createStickerToken,
  STICKER_CATALOG_SIZE,
  StickerMessage,
  StickerPicker,
  stickerIdFromBody,
} from "@/components/StickerKit";

afterEach(() => {
  cleanup();
});

describe("built-in stickers", () => {
  it("provides exactly 1,000 searchable individual sticker illustrations", () => {
    expect(STICKER_CATALOG_SIZE).toBe(1_000);
  });

  it("renders standalone SVG assets and animates the legacy sticker IDs", () => {
    const { rerender } = render(<StickerMessage id="heart" />);
    const heart = screen.getByRole("img", { name: "ありがとう" });
    expect(heart).toHaveClass("sticker-pulse");
    expect(heart).toHaveAttribute("data-sticker-id", "hand-0002");
    expect(heart.querySelector("img")).toHaveAttribute(
      "src",
      expect.stringContaining("/stickers/handdrawn/0002.svg"),
    );
    expect(heart).not.toHaveTextContent("💖");

    rerender(<StickerMessage id="hello" />);
    expect(screen.getByRole("img", { name: "こんにちは" })).toHaveClass("sticker-wiggle");
  });

  it("keeps earlier 20,000-combination IDs readable through stable aliases", () => {
    const { rerender } = render(<StickerMessage id="v-0-0-0" />);
    expect(screen.getByRole("img")).toHaveAttribute("data-sticker-id", "hand-0001");
    expect(stickerIdFromBody("[[soratalk-sticker:v-0-0-0]]")).toBe("v-0-0-0");

    rerender(<StickerMessage id="v-39-19-24" />);
    expect(screen.getByRole("img")).toHaveAttribute("data-sticker-id");
    expect(stickerIdFromBody("[[soratalk-sticker:v-39-19-24]]")).toBe("v-39-19-24");
  });

  it("offers at least eight stickers and sends the stable token when one is picked", () => {
    const onPick = vi.fn();
    render(<StickerPicker onPick={onPick} />);
    const options = screen.getAllByRole("button", { name: /^スタンプ:/ });

    expect(options.length).toBeGreaterThanOrEqual(8);
    fireEvent.click(screen.getByRole("button", { name: "スタンプ: こんにちは ねこ・手描き 0001" }));
    expect(onPick).toHaveBeenCalledOnce();
    expect(onPick).toHaveBeenCalledWith("[[soratalk-sticker:hand-0001]]");
    expect(createStickerToken("hand-0001")).toBe("[[soratalk-sticker:hand-0001]]");
  });

  it("disables all picker options when disabled", () => {
    render(<StickerPicker onPick={vi.fn()} disabled />);
    expect(
      screen.getAllByRole("button").every((button) => (button as HTMLButtonElement).disabled),
    ).toBe(true);
  });

  it("emits reduced-motion CSS for the animated stickers", () => {
    window.matchMedia = vi.fn().mockReturnValue({
      matches: true,
      media: "(prefers-reduced-motion: reduce)",
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    });

    const { container } = render(<StickerMessage id="cheer" />);
    expect(screen.getByRole("img", { name: "やったー" })).toHaveClass("sticker-bob");
    expect(container.querySelector("style")?.textContent).toContain(
      "@media (prefers-reduced-motion: reduce)",
    );
    expect(container.querySelector("style")?.textContent).toContain("animation: none !important");
  });

  it("renders unknown IDs as safe accessible fallback text", () => {
    render(<StickerMessage id={'<script>alert("x")</script>'} />);
    expect(screen.getByRole("img", { name: "不明なスタンプ" })).toHaveTextContent("不明なスタンプ");
    expect(screen.queryByRole("img", { name: /alert/ })).not.toBeInTheDocument();
  });
});
