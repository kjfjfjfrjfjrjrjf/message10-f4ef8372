import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ReactionChips } from "@/components/ChatExtras";

describe("ReactionChips participant display", () => {
  it("opens a visible participant list with a touch-accessible button", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(
      ["reaction-profiles", ["user-a", "user-b"]],
      [
        { id: "user-a", display_name: "あき" },
        { id: "user-b", display_name: "ゆう" },
      ],
    );
    render(
      <QueryClientProvider client={client}>
        <ReactionChips
          items={[{ emoji: "👍", count: 2, mine: false, userIds: ["user-a", "user-b"] }]}
          onToggle={vi.fn()}
        />
      </QueryClientProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "リアクション参加者を表示" }));
    expect(await screen.findByRole("listitem")).toHaveTextContent("👍 あき、ゆう");
    expect(screen.getByRole("button", { name: "リアクション参加者を隠す" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    client.clear();
  });
});
