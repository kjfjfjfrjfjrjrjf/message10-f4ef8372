import { useUiPreferences } from "@/lib/ui-preferences";

export function ExperienceSettings() {
  const { language, easyMode, setLanguage, setEasyMode } = useUiPreferences();
  const english = language === "en";

  return (
    <section className="space-y-5 rounded-3xl bg-card p-6 shadow-soft">
      <div>
        <h2 className="font-bold">{english ? "Display language" : "表示言語"}</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {english
            ? "English changes the main navigation and selected settings labels. Other chat content remains as written."
            : "英語にすると、メインメニューと一部の設定項目を英語で表示します。会話本文やその他の画面は入力された言語のままです。"}
        </p>
        <label className="mt-3 flex items-center justify-between gap-4 text-sm font-medium">
          <span>{english ? "Language" : "言語"}</span>
          <select
            aria-label={english ? "Display language" : "表示言語"}
            className="h-10 min-w-32 rounded-xl border border-input bg-background px-3"
            value={language}
            onChange={(event) => setLanguage(event.target.value === "en" ? "en" : "ja")}
          >
            <option value="ja">日本語</option>
            <option value="en">English</option>
          </select>
        </label>
      </div>

      <div className="border-t pt-4">
        <h2 className="font-bold">{english ? "Easy-to-read display" : "かんたん表示"}</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {english
            ? "Increase the base text size and spacing on this device."
            : "文字と余白を少し大きくし、読みやすくします。この端末に保存されます。"}
        </p>
        <button
          type="button"
          role="switch"
          aria-checked={easyMode}
          onClick={() => setEasyMode(!easyMode)}
          className="mt-3 flex min-h-11 w-full items-center justify-between rounded-xl border px-4 text-left font-semibold"
        >
          <span>{english ? "Use easy-to-read display" : "かんたん表示を使う"}</span>
          <span className={easyMode ? "text-primary" : "text-muted-foreground"}>
            {easyMode ? (english ? "On" : "オン") : english ? "Off" : "オフ"}
          </span>
        </button>
      </div>

      <div className="border-t pt-4">
        <h2 className="font-bold">{english ? "Keyboard shortcuts" : "キーボード操作"}</h2>
        <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
          <li>
            {english ? "Alt + 1–5: Open a main menu page" : "Alt + 1〜5：メインメニューを開く"}
          </li>
          <li>
            {english
              ? "Ctrl/Cmd + Shift + F: Search this chat"
              : "Ctrl/Cmd + Shift + F：トーク内を検索"}
          </li>
          <li>
            {english
              ? "Ctrl/Cmd + Enter: Send the current chat message"
              : "Ctrl/Cmd + Enter：トークのメッセージを送信"}
          </li>
        </ul>
      </div>
    </section>
  );
}
