export const APP_VERSION = "1.0.0";

export type ReleaseNote = {
  version: string;
  date: string;
  title: string;
  items: string[];
};

/** Add the newest release at the top whenever the app is updated. */
export const RELEASE_NOTES: ReleaseNote[] = [
  {
    version: APP_VERSION,
    date: "2026-12-07",
    title: "メディア操作とトーク体験を強化しました",
    items: [
      "iPad・Safariで写真をコピー、保存、ダウンロードできるようになりました。",
      "動画・音声ファイルにもコピー、保存、ダウンロードを追加しました。",
      "写真・動画・音声の長押し／右クリックからも操作を選べるようになりました。",
      "既読・未読の確認をRealtime中心に高速化し、DBへの重複送信を抑えました。",
      "iPadでキーボードを表示したときのトーク画面レイアウトを改善しました。",
    ],
  },
];
