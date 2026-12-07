import { describe, expect, it } from "vitest";
import { buildForwardBody } from "@/components/MessageForwarder";
import { encodeMention } from "@/lib/group-mentions";

describe("message forwarding", () => {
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
});
