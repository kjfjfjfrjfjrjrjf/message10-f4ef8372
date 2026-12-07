export type ReleaseNote = {
  version: string;
  date: string;
  title: string;
  items: string[];
};

/**
 * Add every new release at the top with a new version number.
 * APP_VERSION is derived from that first entry, so the badge and modal cannot drift apart.
 */
export const RELEASE_NOTES: ReleaseNote[] = [
  {
    version: "1.0.1",
    date: "2026-12-07",
    title: "更新のお知らせをさらに見やすくしました",
    items: [
      "最新アップデートをカード形式で確認できるようになりました。",
      "バージョン、更新日、変更内容をタイムラインで見やすく整理しました。",
      "次回以降は新しいバージョンの更新情報を先頭に追加してお知らせします。",
    ],
  },
  {
    version: "1.0.0",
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

export const APP_VERSION = RELEASE_NOTES[0]?.version ?? "0.0.0";
