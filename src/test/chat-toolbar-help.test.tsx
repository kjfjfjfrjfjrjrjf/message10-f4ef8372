import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ChatToolbarHelp } from "@/components/ChatToolbarHelp";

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
});
