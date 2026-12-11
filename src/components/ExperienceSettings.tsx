import { UI_LANGUAGES, useUiPreferences, type UiLanguage } from "@/lib/ui-preferences";
import { useAppI18n } from "@/lib/app-i18n";

const LANGUAGE_LABELS: Record<UiLanguage, string> = {
  ja: "日本語",
  en: "English",
  es: "Español",
  fr: "Français",
  de: "Deutsch",
  "zh-CN": "简体中文",
  "zh-TW": "繁體中文",
  ko: "한국어",
  pt: "Português",
  ru: "Русский",
  ar: "العربية",
  hi: "हिन्दी",
  it: "Italiano",
  nl: "Nederlands",
  tr: "Türkçe",
  pl: "Polski",
  sv: "Svenska",
  id: "Bahasa Indonesia",
  th: "ไทย",
  vi: "Tiếng Việt",
};

export function ExperienceSettings() {
  const { language, easyMode, setLanguage, setEasyMode } = useUiPreferences();
  const { t } = useAppI18n();

  return (
    <section className="space-y-5 rounded-3xl bg-card p-6 shadow-soft">
      <div>
        <h2 className="font-bold">{t("displayLanguage")}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{t("displayLanguageDescription")}</p>
        <label className="mt-3 flex items-center justify-between gap-4 text-sm font-medium">
          <span>{t("language")}</span>
          <select
            aria-label={t("displayLanguage")}
            className="h-10 min-w-32 rounded-xl border border-input bg-background px-3"
            value={language}
            onChange={(event) => {
              const next = event.target.value;
              if ((UI_LANGUAGES as readonly string[]).includes(next))
                setLanguage(next as UiLanguage);
            }}
          >
            {UI_LANGUAGES.map((code) => (
              <option key={code} value={code}>
                {LANGUAGE_LABELS[code]}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="border-t pt-4">
        <h2 className="font-bold">{t("easyDisplay")}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{t("easyDisplayDescription")}</p>
        <button
          type="button"
          role="switch"
          aria-checked={easyMode}
          onClick={() => setEasyMode(!easyMode)}
          className="mt-3 flex min-h-11 w-full items-center justify-between rounded-xl border px-4 text-left font-semibold"
        >
          <span>{t("useEasyDisplay")}</span>
          <span className={easyMode ? "text-primary" : "text-muted-foreground"}>
            {easyMode ? t("on") : t("off")}
          </span>
        </button>
      </div>

      <div className="border-t pt-4">
        <h2 className="font-bold">{t("keyboardShortcuts")}</h2>
        <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
          <li>{t("mainMenuShortcut")}</li>
          <li>{t("searchShortcut")}</li>
          <li>{t("sendShortcut")}</li>
        </ul>
      </div>
    </section>
  );
}
