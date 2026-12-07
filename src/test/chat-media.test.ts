import { describe, expect, it } from "vitest";
import { mediaError, messageWindow } from "@/lib/chat-media";

describe("attachment rules", () => {
  it("accepts any file type, photo format and video length up to 5GB", () => {
    expect(mediaError("image/heic", 1073741825)).toBeNull();
    expect(mediaError("video/quicktime", 4 * 1024 ** 3)).toBeNull();
    expect(mediaError("", 123)).toBeNull();
    expect(mediaError("application/x-anything", 5368709120)).toBeNull();
  });
  it("rejects any byte over the 5GB storage ceiling", () => {
    expect(mediaError("application/pdf", 5368709121)).not.toBeNull();
  });
});
