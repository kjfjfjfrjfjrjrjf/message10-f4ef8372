import { describe, expect, it } from "vitest";
import { summarizeTranscript, SUMMARY_MAX_CHARS } from "@/lib/voice-summary";

describe("summarizeTranscript", () => {
  it("keeps a short message as is", () => {
    expect(summarizeTranscript("明日10時に駅で待ってるね。")).toBe("明日10時に駅で待ってるね。");
  });
  it("shortens a long message to the limit using whole sentences", () => {
    const text =
      "おはよう。今日は天気がいいね。明日の会議は10時から駅前のカフェで行います。会議の資料は明日の朝に送ります。よろしくね。それと週末の予定もまた教えてください。来週は出張なので連絡が遅れるかもしれません。帰ってきたらまたご飯に行こうね。";
    const s = summarizeTranscript(text);
    expect(s.length).toBeLessThanOrEqual(SUMMARY_MAX_CHARS);
    expect(s.length).toBeLessThan(text.length);
    expect(text).toContain(s.split("。")[0] ?? "x");
  });
});
