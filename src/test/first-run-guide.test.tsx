import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { FirstRunGuide } from "@/components/FirstRunGuide";
import { reopenFirstRunGuide } from "@/lib/first-run-guide";

beforeEach(() => localStorage.clear());

describe("first-run guide", () => {
  it("shows once per account and can be reopened", async () => {
    render(<FirstRunGuide userId="user-a" />);
    expect(await screen.findByText("トークを始める")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "次へ" }));
    expect(screen.getByText("通知を整える")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "ガイドを閉じる" }));
    expect(localStorage.getItem("soratalk:first-run-guide-seen:user-a")).toBe("1");

    act(() => reopenFirstRunGuide());
    expect(await screen.findByText("トークを始める")).toBeInTheDocument();
  });

  it("does not show automatically after the account has completed the guide", async () => {
    localStorage.setItem("soratalk:first-run-guide-seen:user-a", "1");
    render(<FirstRunGuide userId="user-a" />);
    expect(screen.queryByText("トークを始める")).not.toBeInTheDocument();
  });
});
