import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LocationCard } from "@/components/LocationShare";

describe("LocationCard", () => {
  it("explains the shared place, coordinates, accuracy, and map action", () => {
    render(
      <LocationCard
        location={{ latitude: 35.681236, longitude: 139.767126, accuracyMeters: 16.4 }}
      />,
    );

    const link = screen.getByRole("link", { name: /共有された場所.*地図で見る/ });
    expect(link).toHaveAttribute("href", "https://www.google.com/maps?q=35.681236%2C139.767126");
    expect(screen.getByText("共有された場所")).toBeInTheDocument();
    expect(screen.getByText("地図を開いて位置を確認")).toBeInTheDocument();
    expect(link).toHaveTextContent(/緯度\s*35\.68124°\s*・\s*経度\s*139\.76713°/);
    expect(link).toHaveTextContent(/位置の誤差：約\s*16m/);
    expect(screen.getByText("地図で見る")).toBeInTheDocument();
  });
});
