import { useEffect, useState } from "react";

export const UI_LANGUAGES = [
  "ja",
  "en",
  "es",
  "fr",
  "de",
  "zh-CN",
  "zh-TW",
  "ko",
  "pt",
  "ru",
  "ar",
  "hi",
  "it",
  "nl",
  "tr",
  "pl",
  "sv",
  "id",
  "th",
  "vi",
] as const;
export type UiLanguage = (typeof UI_LANGUAGES)[number];
export const UI_PREFERENCES_CHANGE_EVENT = "soratalk:ui-preferences-change";
const LANGUAGE_KEY = "soratalk-ui-language";
const EASY_MODE_KEY = "soratalk-easy-mode";

export function getUiLanguage(): UiLanguage {
  if (typeof window === "undefined") return "ja";
  try {
    const stored = window.localStorage.getItem(LANGUAGE_KEY);
    if (stored && (UI_LANGUAGES as readonly string[]).includes(stored)) return stored as UiLanguage;
    return "ja";
  } catch {
    return "ja";
  }
}

export function getEasyMode(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(EASY_MODE_KEY) === "true";
  } catch {
    return false;
  }
}

function announceChange(): void {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(new Event(UI_PREFERENCES_CHANGE_EVENT));
  } catch {
    // Settings remain saved even when custom events are unavailable.
  }
}

export function saveUiLanguage(language: UiLanguage): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LANGUAGE_KEY, language);
  } catch {
    // Keep the current page usable when browser storage is disabled or full.
  }
  announceChange();
}

export function saveEasyMode(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(EASY_MODE_KEY, String(enabled));
  } catch {
    // Keep the current page usable when browser storage is disabled or full.
  }
  announceChange();
}

export function useUiPreferences() {
  const [language, setLanguage] = useState<UiLanguage>("ja");
  const [easyMode, setEasyMode] = useState(false);

  useEffect(() => {
    const sync = () => {
      setLanguage(getUiLanguage());
      setEasyMode(getEasyMode());
    };
    sync();
    window.addEventListener(UI_PREFERENCES_CHANGE_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(UI_PREFERENCES_CHANGE_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  return { language, easyMode, setLanguage: saveUiLanguage, setEasyMode: saveEasyMode };
}
