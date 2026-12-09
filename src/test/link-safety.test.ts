import { describe, expect, it } from "vitest";
import { assessChatLink } from "@/lib/link-safety";

describe("assessChatLink", () => {
  it("flags punycode and Unicode hostnames without network access", () => {
    expect(assessChatLink("https://xn--pple-43d.com")?.reasons).toContain("punycode-host");
    expect(assessChatLink("https://раураl.com")?.reasons).toEqual(
      expect.arrayContaining(["punycode-host", "unicode-host"]),
    );
  });

  it("flags credentials, HTTP, and literal IPv4/IPv6 addresses", () => {
    expect(assessChatLink("https://user:secret@example.com")?.reasons).toContain("credentials");
    expect(assessChatLink("http://example.com")?.reasons).toContain("insecure-transport");
    expect(assessChatLink("https://192.0.2.10/path")?.reasons).toContain("ip-address");
    expect(assessChatLink("https://[2001:db8::1]/path")?.reasons).toContain("ip-address");
  });

  it("flags a visible host that differs from the destination host", () => {
    expect(
      assessChatLink("https://evil.example/path", "https://trusted.example")?.reasons,
    ).toContain("displayed-host-mismatch");
    expect(assessChatLink("https://www.example.com", "example.com")?.suspicious).toBe(false);
    expect(assessChatLink("https://evil.example", "こちらを開く")?.suspicious).toBe(false);
  });

  it("leaves an ordinary HTTPS URL unflagged and ignores non-web schemes", () => {
    expect(assessChatLink("https://example.com/path")?.suspicious).toBe(false);
    expect(assessChatLink("mailto:test@example.com")).toBeNull();
  });
});
