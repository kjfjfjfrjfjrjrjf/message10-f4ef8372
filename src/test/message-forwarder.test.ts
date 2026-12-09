import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MessageForwarder, buildForwardBody } from "@/components/MessageForwarder";
import type { Group, Profile } from "@/lib/data";
import { encodeMention } from "@/lib/group-mentions";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  inserted: vi.fn(),
  notifyEvent: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: mocks.from },
}));
vi.mock("@/lib/notify.functions", () => ({ notifyEvent: mocks.notifyEvent }));
vi.mock("sonner", () => ({
  toast: { success: mocks.toastSuccess, error: mocks.toastError },
}));

const friends = Array.from({ length: 21 }, (_, index) => ({
  id: `friend-${index + 1}`,
  display_name: `友だち${index + 1}`,
})) as unknown as Profile[];
const groups = [{ id: "group-1", name: "グループ1" }] as unknown as Group[];

function renderForwarder() {
  return render(
    React.createElement(MessageForwarder, {
      body: "original text",
      currentUserId: "me",
      sourceKind: "friend",
      sourceId: "source",
      friends,
      groups,
    }),
  );
}

function selectTarget(name: string) {
  fireEvent.click(screen.getByRole("checkbox", { name: `${name}を選択` }));
}

function selectOneAndSend(name: string) {
  selectTarget(name);
  fireEvent.click(screen.getByRole("button", { name: "選択した1件へ転送" }));
}

describe("message forwarding", () => {
  beforeEach(() => {
    mocks.from.mockReset();
    mocks.inserted.mockReset();
    mocks.notifyEvent.mockReset().mockResolvedValue(undefined);
    mocks.toastSuccess.mockReset();
    mocks.toastError.mockReset();
    mocks.from.mockImplementation((table: string) => ({
      insert: (row: Record<string, string>) => {
        mocks.inserted(table, row);
        return {
          select: () => ({
            single: async () => ({
              data: { id: `message-${mocks.inserted.mock.calls.length}` },
              error: null,
            }),
          }),
        };
      },
    }));
  });

  afterEach(() => cleanup());

  it("adds a visible forwarding label", () => {
    expect(buildForwardBody("  original text  ")).toBe("↪ 転送\noriginal text");
  });

  it("keeps the forwarded body within the existing database limit", () => {
    const result = buildForwardBody("x".repeat(1100));
    expect(result.length).toBeLessThanOrEqual(1000);
    expect(result.startsWith("↪ 転送\n")).toBe(true);
  });

  it("does not carry recipient-bound mention tokens into another conversation", () => {
    const body = encodeMention("123e4567-e89b-42d3-a456-426614174000", "Aさん");
    expect(buildForwardBody(body)).toBe("↪ 転送\n@Aさん");
    expect(buildForwardBody(body)).not.toContain("soratalk-mention");
  });

  it("forwards one message to selected personal and group conversations", async () => {
    renderForwarder();
    fireEvent.click(screen.getByRole("button", { name: "別のトークへ転送" }));
    selectTarget("友だち1");
    selectTarget("グループ1");
    fireEvent.click(screen.getByRole("button", { name: "選択した2件へ転送" }));

    await waitFor(() => expect(mocks.inserted).toHaveBeenCalledTimes(2));
    expect(mocks.inserted).toHaveBeenNthCalledWith(1, "messages", {
      sender_id: "me",
      receiver_id: "friend-1",
      body: "↪ 転送\noriginal text",
    });
    expect(mocks.inserted).toHaveBeenNthCalledWith(2, "group_messages", {
      sender_id: "me",
      group_id: "group-1",
      body: "↪ 転送\noriginal text",
    });
    expect(await screen.findByText("転送完了: 成功 2件、失敗 0件")).toBeInTheDocument();
  });

  it("preserves the single-recipient flow", async () => {
    renderForwarder();
    fireEvent.click(screen.getByRole("button", { name: "別のトークへ転送" }));
    selectOneAndSend("友だち1");

    await waitFor(() => expect(mocks.inserted).toHaveBeenCalledTimes(1));
    expect(mocks.inserted).toHaveBeenCalledWith(
      "messages",
      expect.objectContaining({ receiver_id: "friend-1" }),
    );
    expect(await screen.findByText("転送完了: 成功 1件、失敗 0件")).toBeInTheDocument();
  });

  it("does not issue duplicate sends when the send button is clicked twice", async () => {
    let release: ((value: { data: { id: string }; error: null }) => void) | undefined;
    mocks.from.mockImplementation((table: string) => ({
      insert: (row: Record<string, string>) => {
        mocks.inserted(table, row);
        return {
          select: () => ({
            single: () =>
              new Promise<{ data: { id: string }; error: null }>((resolve) => {
                release = resolve;
              }),
          }),
        };
      },
    }));

    renderForwarder();
    fireEvent.click(screen.getByRole("button", { name: "別のトークへ転送" }));
    selectOneAndSend("友だち1");
    fireEvent.click(screen.getByRole("button", { name: "転送中…" }));
    expect(mocks.inserted).toHaveBeenCalledTimes(1);
    release?.({ data: { id: "message-once" }, error: null });
    await screen.findByText("転送完了: 成功 1件、失敗 0件");
    expect(mocks.inserted).toHaveBeenCalledTimes(1);
  });

  it("limits selection to 20 destinations", () => {
    renderForwarder();
    fireEvent.click(screen.getByRole("button", { name: "別のトークへ転送" }));
    for (let index = 1; index <= 20; index += 1) selectTarget(`友だち${index}`);

    expect(screen.getByText("選択中: 20/20件")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "友だち21を選択" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "選択した20件へ転送" })).toBeEnabled();
  });

  it("reports partial failures without hiding successful sends", async () => {
    mocks.from.mockImplementation((table: string) => ({
      insert: (row: Record<string, string>) => {
        mocks.inserted(table, row);
        return {
          select: () => ({
            single: async () =>
              row["receiver_id"] === "friend-2"
                ? { data: null, error: new Error("not allowed") }
                : { data: { id: "message-ok" }, error: null },
          }),
        };
      },
    }));

    renderForwarder();
    fireEvent.click(screen.getByRole("button", { name: "別のトークへ転送" }));
    selectTarget("友だち1");
    selectTarget("友だち2");
    fireEvent.click(screen.getByRole("button", { name: "選択した2件へ転送" }));

    expect(await screen.findByText("転送完了: 成功 1件、失敗 1件")).toBeInTheDocument();
    expect(screen.getByText("転送できなかった宛先: 友だち2")).toBeInTheDocument();
    expect(mocks.toastError).toHaveBeenCalledWith("1件転送、1件は転送できませんでした");
  });
});
