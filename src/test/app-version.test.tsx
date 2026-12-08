import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { AppVersion } from "@/components/AppVersion";
import { UpdateNotice } from "@/components/UpdateNotice";
import { APP_VERSION } from "@/lib/app-version";
import { LATEST_RELEASE_VERSION } from "@/lib/release-notes";

// A later build must not break the release-history filter or label.
vi.mock("@/lib/app-version", () => ({ APP_VERSION: "2.2.99" }));

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("App version display", () => {
  it("renders the build and feature release versions separately", () => {
    render(<AppVersion />);
    expect(screen.getByText(`v${APP_VERSION}`)).toBeInTheDocument();
    expect(screen.getByText(`v${LATEST_RELEASE_VERSION}`)).toBeInTheDocument();
    expect(screen.getByText("現在のバージョン")).toBeInTheDocument();
  });

  it("keeps the newest feature release visible after a later build", () => {
    render(<UpdateNotice />);
    fireEvent.click(
      screen.getByRole("button", {
        name: new RegExp(`最新の更新情報 v${LATEST_RELEASE_VERSION}`),
      }),
    );
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(
      `v${LATEST_RELEASE_VERSION}の更新内容`,
    );
    expect(screen.getByText(new RegExp(`アプリ本体 v${APP_VERSION}`))).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "新着のみ" }));
    expect(
      screen.getByRole("heading", { name: new RegExp(`v${LATEST_RELEASE_VERSION}｜`) }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /v2\.2\.22｜/ })).not.toBeInTheDocument();
  });
});
