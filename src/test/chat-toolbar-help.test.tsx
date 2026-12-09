import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ChatDisplayToggle, ChatToolbarHelp } from "@/components/ChatToolbarHelp";

describe("ChatToolbarHelp", () => {
  it("explains the direct-chat toolbar buttons", () => {
    render(<ChatToolbarHelp kind="friend" />);
    fireEvent.click(screen.getByRole("button", { name: "トークのボタンの説明" }));

    expect(screen.getByRole("heading", { name: "トークのボタンの説明" })).toBeInTheDocument();
    expect(screen.getByText("過去のメッセージ検索")).toBeInTheDocument();
    expect(screen.getByText("予約送信")).toBeInTheDocument();
    expect(screen.getByText("このフレンドと共有した写真をまとめて見ます。")).toBeInTheDocument();
  });

  it("explains the group-chat toolbar buttons", () => {
    render(<ChatToolbarHelp kind="group" />);
    fireEvent.click(screen.getByRole("button", { name: "トークのボタンの説明" }));

    expect(screen.getByText("週ごとのまとめ")).toBeInTheDocument();
    expect(screen.getByText("アルバム・ノート")).toBeInTheDocument();
    expect(screen.getByText("グループ名簿")).toBeInTheDocument();
  });

  it("shows Escape as a shortcut for leaving wide chat", () => {
    const onToggle = vi.fn();
    render(<ChatDisplayToggle enabled onToggle={onToggle} />);

    const button = screen.getByRole("button", { name: "通常表示に戻す（Esc）" });
    fireEvent.click(button);
    expect(onToggle).toHaveBeenCalledOnce();
  });
});
