import { useUiPreferences, type UiLanguage } from "@/lib/ui-preferences";

export type AppTranslationKey =
  | "mainMenu"
  | "friends"
  | "chats"
  | "online"
  | "files"
  | "settings"
  | "pendingRequests"
  | "unread"
  | "displayLanguage"
  | "displayLanguageDescription"
  | "language"
  | "easyDisplay"
  | "easyDisplayDescription"
  | "useEasyDisplay"
  | "on"
  | "off"
  | "keyboardShortcuts"
  | "mainMenuShortcut"
  | "searchShortcut"
  | "sendShortcut"
  | "openApp"
  | "loginExpired"
  | "signedOut"
  | "back"
  | "forgotPassword"
  | "checkEmail"
  | "sendResetEmail"
  | "returnToLogin"
  | "googleContinue"
  | "or"
  | "login"
  | "signUp"
  | "displayName"
  | "password"
  | "passwordRequirements"
  | "receiveVerificationCode"
  | "verify"
  | "resendCode"
  | "settingsNotifications"
  | "attachments"
  | "openAttachmentList"
  | "appearance"
  | "firstRunGuide"
  | "viewGuide"
  | "changePassword"
  | "currentPassword"
  | "newPassword"
  | "change"
  | "logout"
  | "deleteAccount"
  | "confirmDelete";

type TranslationTable = Record<AppTranslationKey, string>;

const english: TranslationTable = {
  mainMenu: "Main menu",
  friends: "Friends",
  chats: "Chats",
  online: "Online",
  files: "Files",
  settings: "Settings",
  pendingRequests: "Pending requests: {count}",
  unread: "Unread: {count}",
  displayLanguage: "Display language",
  displayLanguageDescription:
    "All application controls use the selected language. Conversation content remains as written by participants.",
  language: "Language",
  easyDisplay: "Easy-to-read display",
  easyDisplayDescription: "Increase the base text size and spacing on this device.",
  useEasyDisplay: "Use easy-to-read display",
  on: "On",
  off: "Off",
  keyboardShortcuts: "Keyboard shortcuts",
  mainMenuShortcut: "Alt + 1–5: Open a main menu page",
  searchShortcut: "Ctrl/Cmd + Shift + F: Search this chat",
  sendShortcut: "Ctrl/Cmd + Enter: Send the current chat message",
  openApp: "Opening SoraTalk…",
  loginExpired: "Your login session expired. Please sign in again.",
  signedOut: "This device was signed out. Please sign in again.",
  back: "Back",
  forgotPassword: "Forgot your password?",
  checkEmail: "Check your email",
  sendResetEmail: "Send reset email",
  returnToLogin: "Return to login",
  googleContinue: "Continue with Google",
  or: "or",
  login: "Log in",
  signUp: "Sign up",
  displayName: "Display name",
  password: "Password",
  passwordRequirements: "Password (8+ characters, letters and numbers)",
  receiveVerificationCode: "Sign up and receive a verification code",
  verify: "Verify",
  resendCode: "Resend code",
  settingsNotifications: "Notifications",
  attachments: "Attachments",
  openAttachmentList: "Open attachment list",
  appearance: "Appearance (light/dark)",
  firstRunGuide: "First-run guide",
  viewGuide: "View guide",
  changePassword: "Change password",
  currentPassword: "Current password",
  newPassword: "New password (8+ characters, letters and numbers)",
  change: "Change",
  logout: "Log out",
  deleteAccount: "Permanently delete account",
  confirmDelete: "Are you sure you want to delete this account?",
};

const japanese: TranslationTable = {
  ...english,
  mainMenu: "メインメニュー",
  friends: "友だち",
  chats: "トーク",
  online: "オンライン",
  files: "添付",
  settings: "設定",
  pendingRequests: "未対応の申請 {count}件",
  unread: "未読 {count}件",
  displayLanguage: "表示言語",
  displayLanguageDescription:
    "アプリの操作項目を選択した言語で表示します。会話本文は参加者が入力したまま表示されます。",
  language: "言語",
  easyDisplay: "かんたん表示",
  easyDisplayDescription: "文字と余白を少し大きくし、読みやすくします。この端末に保存されます。",
  useEasyDisplay: "かんたん表示を使う",
  on: "オン",
  off: "オフ",
  keyboardShortcuts: "キーボード操作",
  mainMenuShortcut: "Alt + 1〜5：メインメニューを開く",
  searchShortcut: "Ctrl/Cmd + Shift + F：トーク内を検索",
  sendShortcut: "Ctrl/Cmd + Enter：トークのメッセージを送信",
  openApp: "そらトークを開いています…",
  loginExpired: "ログインの有効期限が切れました。再度ログインしてください。",
  signedOut: "この端末のログイン状態が終了しました。再度ログインしてください。",
  back: "戻る",
  forgotPassword: "パスワードを忘れた方",
  checkEmail: "メールを確認してください",
  sendResetEmail: "再設定メールを送る",
  returnToLogin: "ログインに戻る",
  googleContinue: "Googleで続ける",
  or: "または",
  login: "ログイン",
  signUp: "新規登録",
  displayName: "表示名",
  password: "パスワード",
  passwordRequirements: "パスワード（8文字以上・英字と数字）",
  receiveVerificationCode: "登録して確認コードを受け取る",
  verify: "確認する",
  resendCode: "コードを再送",
  settingsNotifications: "通知",
  attachments: "添付ファイル",
  openAttachmentList: "添付ファイル一覧を開く",
  appearance: "表示（ライト／ダーク）",
  firstRunGuide: "初回ガイド",
  viewGuide: "ガイドを見る",
  changePassword: "パスワード変更",
  currentPassword: "今のパスワード",
  newPassword: "新しいパスワード（8文字以上・英字と数字）",
  change: "変更する",
  logout: "ログアウト",
  deleteAccount: "アカウントの完全削除",
  confirmDelete: "本当に削除しますか？",
};

export function getAppTranslation(language: UiLanguage, key: AppTranslationKey): string {
  // Japanese has a complete native resource. Other locales intentionally use
  // the complete English resource rather than leaving Japanese fragments.
  return (language === "ja" ? japanese : english)[key];
}

export function intlLocaleForUiLanguage(language: UiLanguage): string {
  return language === "zh-CN" ? "zh-CN" : language === "zh-TW" ? "zh-TW" : language;
}

/** Returns Japanese only for the Japanese UI; all other locales use English. */
export function localizedUiText(language: UiLanguage, japaneseText: string, englishText: string) {
  return language === "ja" ? japaneseText : englishText;
}

export function appText(
  language: UiLanguage,
  key: AppTranslationKey,
  values?: Record<string, string | number>,
): string {
  let text = getAppTranslation(language, key);
  for (const [name, value] of Object.entries(values ?? {})) {
    text = text.replaceAll(`{${name}}`, String(value));
  }
  return text;
}

export function useAppI18n() {
  const { language } = useUiPreferences();
  return {
    language,
    t: (key: AppTranslationKey, values?: Record<string, string | number>) =>
      appText(language, key, values),
  };
}
