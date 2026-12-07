import { describe, expect, it } from "vitest";
import { extractSharedLinks } from "@/lib/shared-links";

describe("extractSharedLinks", () => {
  it("extracts unique HTTP and HTTPS links and trims sentence punctuation", () => {
    expect(
      extractSharedLinks(
        "https://example.com/a. https://example.com/a http://example.org/path, and https://example.net",
      ),
    ).toEqual(["https://example.com/a", "http://example.org/path", "https://example.net/"]);
  });

  it("ignores non-web schemes and internal metadata events", () => {
    expect(extractSharedLinks("mailto:test@example.com javascript:alert(1)")).toEqual([]);
    expect(extractSharedLinks("[[soratalk:note:v1]] https://private.example/path")).toEqual([]);
    expect(extractSharedLinks(null)).toEqual([]);
  });
});
