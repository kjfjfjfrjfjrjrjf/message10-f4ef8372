import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { QuickReplies } from "@/components/QuickReplies";

describe("QuickReplies", () => {
  it("shows eight keyboard-focusable reply buttons in an accessible group", () => {
    render(<QuickReplies onSelect={vi.fn()} />);

    const group = screen.getByRole("group", { name: "返信の定型文" });
    const buttons = within(group).getAllByRole("button");

    expect(buttons).toHaveLength(8);
    expect(buttons[0]).toHaveTextContent("ありがとうございます！");
    expect(buttons[7]).toHaveTextContent("よろしくお願いします。");
    expect(buttons.every((button) => button.getAttribute("type") === "button")).toBe(true);
    expect(buttons.every((button) => !(button as HTMLButtonElement).disabled)).toBe(true);
    buttons[0]!.focus();
    expect(document.activeElement).toBe(buttons[0]);
  });

  it("passes the selected phrase to onSelect", () => {
    const onSelect = vi.fn();
    render(<QuickReplies onSelect={onSelect} />);

    fireEvent.click(screen.getByRole("button", { name: "少々お待ちください。" }));

    expect(onSelect).toHaveBeenCalledExactlyOnceWith("少々お待ちください。");
  });
});
