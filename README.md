# Message10

Message10は、友だちとのチャット、グループ会話、音声・ビデオ通話などを提供するWebアプリです。[Lovable](https://lovable.dev)と連携して開発しています。

- **公開アプリ**: https://message10.lovable.app
- **Lovableエディター**: https://lovable.dev/projects/33476b6e-7837-4cbe-85fc-818022e54688
- **GitHub**: https://github.com/kjfjfjfrjfjrjrjf/message10-f4ef8372（既定ブランチ: `main`）

## 技術構成

React 19 / TypeScript / TanStack Start / Vite 8を使用しています。認証・データ・RealtimeはSupabase、UIはTailwind CSSなどで構成されています。ビルド設定はLovableの統合設定を利用します。

## ローカル開発

Node.js **22.12.0以上**と**pnpm 11.25.0**が必要です。`package.json`の`packageManager`に合わせてpnpmを用意してください。

```sh
git clone https://github.com/kjfjfjfrjfjrjrjf/message10-f4ef8372.git
cd message10-f4ef8372
pnpm install --frozen-lockfile
pnpm dev
```

環境変数は既存の公開設定と`.env.example`を確認し、必要に応じて`.env.local`へ自分のプロジェクトの公開設定を記入してください。`VITE_*`はブラウザーに公開されます。サービスロール鍵やその他の秘密情報は絶対に設定しないでください。

## よく使うコマンド

| コマンド                                    | 用途                               | アプリバージョンの更新 |
| ------------------------------------------- | ---------------------------------- | ---------------------- |
| `pnpm dev`                                  | 開発サーバー                       | なし                   |
| `pnpm test:version`                         | ビルド・バージョン管理の契約テスト | なし                   |
| `pnpm test`                                 | アプリのテスト                     | なし                   |
| `pnpm typecheck`                            | TypeScriptの型チェック             | なし                   |
| `pnpm build:check`                          | バージョンを変えない本番ビルド検証 | なし                   |
| `pnpm build`                                | 通常ビルド                         | patchを1回更新         |
| `pnpm build:dev`                            | developmentモードのビルド          | patchを1回更新         |
| `pnpm version:show`                         | 現在のバージョン確認               | なし                   |
| `pnpm version:patch` / `pnpm version:minor` | 明示的なバージョン更新             | 指定した更新を1回実行  |

`version.json`がアプリバージョンの唯一の正本です。通常ビルドはVite実行前にpatchを1回増やし、失敗時は元に戻します。更新を永続化するには`version.json`のコミットが必要です。手動更新の直後に通常ビルドすると、さらにpatchが増えるため、検証だけなら`build:check`を使ってください。

機能のお知らせは`src/lib/release-notes.ts`で別に管理します。ビルド番号の更新だけで新機能のお知らせを作成・再表示する運用にはしません。

## ディレクトリ

```text
src/
  routes/              # ページ・ルーティング
  components/          # 共通UI
  lib/                 # アプリ処理・バージョン表示・リリースノート
scripts/               # ビルドラッパー・バージョンCLIとテスト
version.json           # アプリバージョンの正本
.github/workflows/     # CI（検証とmainのバージョン永続化）
docs/                  # 開発・検証手順
drizzle/               # Lovable管理のデータベース定義
supabase/              # Supabase設定・Lovable管理のマイグレーション
```

## GitHub・Lovableとの連携

Lovableの変更はリポジトリへコミットされ、GitHubの`main`へpushした変更もLovableエディターへ同期されます。作業前に[AGENTS.md](AGENTS.md)を読み、データベース定義・マイグレーション・自動生成ファイルは手動で変更しないでください。公開済み履歴のforce push、rebase、amend、squashはLovable側の履歴を壊すおそれがあるため禁止です。

CIは`main`向けのPull Requestで読み取り専用の検証を実行し、`main`への通常pushでは検証後にビルドして`version.json`だけを自動コミットします。**CI成功は公開・デプロイ完了を意味しません。** 書き込み権限やブランチ保護の確認を含む詳しい運用は[開発ガイド](docs/development.md)を参照してください。
