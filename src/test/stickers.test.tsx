import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import {
  createStickerToken,
  STICKER_CATALOG_SIZE,
  StickerMessage,
  StickerPicker,
} from "@/components/StickerKit";

afterEach(() => {
  cleanup();
});

describe("built-in stickers", () => {
  it("provides exactly 20,000 searchable sticker combinations", () => {
    expect(STICKER_CATALOG_SIZE).toBe(20_000);
  });

  it("renders original SVG artwork and animates the legacy sticker IDs", () => {
    const { rerender } = render(<StickerMessage id="heart" />);
    const heart = screen.getByRole("img", { name: "ありがとう" });
    expect(heart).toHaveClass("sticker-pulse");
    expect(heart.querySelector('svg[data-sticker-artwork="original-svg"]')).toBeInTheDocument();
    expect(heart).not.toHaveTextContent("💖");

    rerender(<StickerMessage id="hello" />);
    expect(screen.getByRole("img", { name: "こんにちは" })).toHaveClass("sticker-wiggle");
  });

  it("renders a distinct deterministic illustration for each generated sticker ID", () => {
    const { rerender } = render(<StickerMessage id="v-0-0-0" />);
    const first = screen.getByRole("img").querySelector("svg");
    expect(first).toHaveAttribute("data-character-index", "0");
    expect(first).toHaveAttribute("data-mood-index", "0");
    expect(first).toHaveAttribute("data-theme-index", "0");
    const firstCharacterIndex = first?.getAttribute("data-character-index");

    rerender(<StickerMessage id="v-1-0-0" />);
    const second = screen.getByRole("img").querySelector("svg");
    expect(second).toHaveAttribute("data-character-index", "1");
    expect(second?.getAttribute("data-character-index")).not.toBe(firstCharacterIndex);
  });

  it("offers at least eight stickers and sends the stable token when one is picked", () => {
    const onPick = vi.fn();
    render(<StickerPicker onPick={onPick} />);
    const options = screen.getAllByRole("button", { name: /^スタンプ:/ });

    expect(options.length).toBeGreaterThanOrEqual(8);
    fireEvent.click(screen.getByRole("button", { name: "スタンプ: こんにちは" }));
    expect(onPick).toHaveBeenCalledOnce();
    expect(onPick).toHaveBeenCalledWith("[[soratalk-sticker:hello]]");
    expect(createStickerToken("hello")).toBe("[[soratalk-sticker:hello]]");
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
