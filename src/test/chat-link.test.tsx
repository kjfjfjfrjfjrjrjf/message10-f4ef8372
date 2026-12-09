import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FormattedText } from "@/components/MessageTools";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("message markdown links", () => {
  it("opens ordinary HTTPS links directly in a new tab", () => {
    render(<FormattedText body="[site](https://example.com/path)" />);
    expect(screen.getByRole("link", { name: "site" })).toHaveAttribute(
      "href",
      "https://example.com/path",
    );
    expect(screen.getByRole("link", { name: "site" })).toHaveAttribute("target", "_blank");
  });

  it("holds a suspicious link until the user confirms and shows its domain and URL", () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    render(<FormattedText body="[https://trusted.example](http://192.0.2.8/path)" />);

    fireEvent.click(screen.getByRole("button", { name: "https://trusted.example" }));
    expect(
      screen.getByRole("heading", { name: "不審なリンクの可能性があります" }),
    ).toBeInTheDocument();
    expect(screen.getByText("192.0.2.8", { exact: true })).toBeInTheDocument();
    expect(screen.getByText("http://192.0.2.8/path", { exact: true })).toBeInTheDocument();
    expect(open).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "このURLを開く" }));
    expect(open).toHaveBeenCalledWith("http://192.0.2.8/path", "_blank", "noopener,noreferrer");
  });

  it("does not navigate when the user cancels", () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    render(<FormattedText body="[link](http://example.com)" />);

    fireEvent.click(screen.getByRole("button", { name: "link" }));
    fireEvent.click(screen.getByRole("button", { name: "キャンセル" }));
    expect(open).not.toHaveBeenCalled();
    expect(screen.queryByRole("heading", { name: "不審なリンクの可能性があります" })).toBeNull();
  });
});
