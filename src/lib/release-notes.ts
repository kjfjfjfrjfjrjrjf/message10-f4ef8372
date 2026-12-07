export type ReleaseNote = {
  version: string;
  date: string;
  title: string;
  items: string[];
};

export type DeviceKind = "ipad" | "iphone" | "android" | "desktop";

/** Add every new release at the top with a new version number. */
export const RELEASE_NOTES: ReleaseNote[] = [
  {
    version: "1.0.8",
    date: "2026-12-07",
    title: "セッション期限切れの再認証案内を追加しました",
    items: [
      "認証状態の変更と通信復帰時のセッション状態を自動確認します。",
      "期限切れや強制ログアウトを検知すると、理由を表示してログイン画面へ案内します。",
      "設定画面から現在のセッションを手動で再確認できるようにしました。",
    ],
  },
  {
    version: "1.0.7",
    date: "2026-12-07",
    title: "ログイン・セッション管理を強化しました",
    items: [
      "設定画面で現在の端末、ログイン方法、最終ログイン、セッション更新予定を確認できます。",
      "この端末だけのログアウトと、すべての端末からのログアウトを分けて操作できます。",
      "全端末ログアウトには確認ダイアログを表示し、意図しない操作を防止します。",
    ],
  },
  {
    version: "1.0.6",
    date: "2026-12-07",
    title: "通知履歴と送信エラーの再試行に対応しました",
    items: [
      "受信したメッセージ・グループ・通話・フレンド申請を端末の通知履歴へ保存します。",
      "設定画面から通知履歴の確認、個別既読、全件既読、削除ができます。",
      "送信待ちメッセージに「今すぐ再試行」ボタンを追加しました。",
    ],
  },
  {
    version: "1.0.5",
    date: "2026-12-07",
    title: "オフライン送信待ちと自動再送に対応しました",
    items: [
      "通信が切れているときもテキストメッセージを送信待ちとして保存します。",
      "通信が復旧すると、送信待ちのメッセージを順番に自動送信します。",
      "送信済みのキュー項目はすぐに削除し、同じ項目を二重処理しないようにしました。",
      "写真・動画・音声はファイル本体を端末へ保持しない安全設計のため、従来どおり通信復旧後に再送してください。",
    ],
  },
  {
    version: "1.0.4",
    date: "2026-12-07",
    title: "オンライン一覧をデスクトップ画面に最適化しました",
    items: [
      "デスクトップではオンラインとオフラインの一覧を2カラムで表示します。",
      "画面幅に合わせてカードを拡大し、余白が多すぎる表示を改善しました。",
      "スマートフォンでは従来どおり縦並びで、iPadでは幅に応じて自然に切り替わります。",
    ],
  },
  {
    version: "1.0.3",
    date: "2026-12-07",
    title: "通信状態の表示を追加しました",
    items: [
      "オフラインになったとき、すべての端末で状態バナーを表示します。",
      "通信が復旧すると自動で復旧通知を表示します。",
      "通信復帰後の自動再試行を次のチャット送信キュー実装へつなげられる基盤を追加しました。",
    ],
  },
  {
    version: "1.0.2",
    date: "2026-12-07",
    title: "端末ごとの新着お知らせに対応しました",
    items: [
      "新しいバージョンを初めて開いた端末では、お知らせモーダルを自動表示します。",
      "未読の更新があるとヘッダーに新着バッジを表示します。",
      "iPad・iPhone・Android・デスクトップごとに表示タイミングとレイアウトを最適化しました。",
      "端末ごとにお知らせの既読状態を管理するため、別の機種でも新着を見逃しません。",
    ],
  },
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

export function detectDeviceKind(userAgent = "", maxTouchPoints = 0): DeviceKind {
  if (/iPad/i.test(userAgent) || (/Macintosh/i.test(userAgent) && maxTouchPoints > 1))
    return "ipad";
  if (/iPhone|iPod/i.test(userAgent)) return "iphone";
  if (/Android/i.test(userAgent)) return "android";
  return "desktop";
}

export function releaseSeenKey(device: DeviceKind, version = APP_VERSION) {
  return `soratalk:release-seen:${device}:${version}`;
}
