import { describe, expect, it } from "vitest";
import { getCallTranslation, getCallTranslations } from "@/lib/call-i18n";

describe("call translation resources", () => {
  it("returns translated call controls for supported locales", () => {
    expect(getCallTranslation("ja", "backgroundBlur")).toBe("背景ぼかし");
    expect(getCallTranslation("es", "exposureCorrection")).toContain("exposición");
    expect(getCallTranslation("zh-CN", "hdrStyle")).toContain("HDR");
    expect(getCallTranslation("ar", "callSettings")).toContain("المكالمة");
  });

  it("falls back to English for a locale without a dedicated resource", () => {
    expect(getCallTranslation("hi", "backgroundBlur")).toBe("Background blur");
    expect(getCallTranslations("vi").camera).toBe("Camera");
  });

  it("keeps every resource complete for every translation key", () => {
    const keys = Object.keys(getCallTranslations("en"));
    for (const language of ["ja", "es", "fr", "de", "zh-CN", "ko", "pt", "ru", "ar"] as const) {
      expect(Object.keys(getCallTranslations(language))).toEqual(keys);
    }
  });
});
