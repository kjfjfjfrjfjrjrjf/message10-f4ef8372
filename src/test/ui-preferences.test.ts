import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getEasyMode,
  getUiLanguage,
  saveEasyMode,
  saveUiLanguage,
  UI_PREFERENCES_CHANGE_EVENT,
} from "@/lib/ui-preferences";

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe("local UI preferences", () => {
  it("defaults to Japanese and regular text size", () => {
    expect(getUiLanguage()).toBe("ja");
    expect(getEasyMode()).toBe(false);
  });

  it("saves the language and easy-to-read option", () => {
    saveUiLanguage("en");
    saveEasyMode(true);
    expect(getUiLanguage()).toBe("en");
    expect(getEasyMode()).toBe(true);
  });

  it("notifies same-tab settings listeners after changes", () => {
    const listener = vi.fn();
    window.addEventListener(UI_PREFERENCES_CHANGE_EVENT, listener);
    saveUiLanguage("en");
    saveEasyMode(true);
    window.removeEventListener(UI_PREFERENCES_CHANGE_EVENT, listener);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("falls back safely when local storage throws", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("storage unavailable");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("storage unavailable");
    });
    expect(getUiLanguage()).toBe("ja");
    expect(getEasyMode()).toBe(false);
    expect(() => saveUiLanguage("en")).not.toThrow();
    expect(() => saveEasyMode(true)).not.toThrow();
  });
});
