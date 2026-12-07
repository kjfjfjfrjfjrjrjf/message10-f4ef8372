# 開発ガイド

## 前提と変更範囲

リポジトリは https://github.com/kjfjfjfrjfjrjrjf/message10-f4ef8372 、既定ブランチは`main`です。Node.js 22.12.0以上、pnpm 11.25.0を使用し、依存関係は`pnpm install --frozen-lockfile`でインストールします。CIではNode.js 22系を使用します。

作業前に[AGENTS.md](../AGENTS.md)を確認してください。`drizzle/`、`supabase/migrations/`、自動生成と明記されたファイルは手動で変更せず、Lovableに依頼します。Vite/TanStack Startの既存統合設定に、同じプラグインを重複追加しないでください。

## 環境変数

既存の追跡対象`.env`には公開用のSupabase設定だけが含まれています。設定名は`.env.example`を参照し、別環境が必要な場合は`.env.local`などへ正しい公開値を設定してください。公開URL、プロジェクトID、publishable keyはクライアント向け設定です。これらが公開される前提で、データアクセスはSupabase側の認可・RLSで制御します。

`VITE_*`はブラウザーのバンドルへ公開されるため、サービスロール鍵、`LOVABLE_API_KEY`、その他の秘密情報を入れてはいけません。秘密情報はLovableのSecretsなどサーバー側の管理領域に置き、Gitへコミットしません。現在のCIは追跡済みの公開設定を利用し、Supabaseの秘密鍵やデプロイ用Secretsを要求しません。将来GitHub ActionsのRepository variablesを利用する場合も、`VITE_*`には公開値だけを設定してください。

## 日常の検証

```sh
pnpm install --frozen-lockfile
pnpm dev
```

変更後は以下で検証します。いずれも本物の`version.json`の値を増やしません。

```sh
pnpm test:version
pnpm test
pnpm typecheck
pnpm build:check
```

`test:version`は`node --test scripts/version.test.mjs`、アプリの`test`はVitest、`typecheck`は`tsc --noEmit`です。`build:check`は通常ビルドと同じラッパーを`--no-bump`付きで実行します。開発サーバーやテストを実行しただけではバージョンは変わりません。

## ビルドとアプリバージョン

アプリの`APP_VERSION`は`version.json`を参照します。`package.json`などへ独立したアプリバージョンを持たせず、更新元を一本化します。

| 操作                 | 実行内容                                    | 更新                 |
| -------------------- | ------------------------------------------- | -------------------- |
| `pnpm build`         | `node scripts/build.mjs`                    | patch +1             |
| `pnpm build:dev`     | `node scripts/build.mjs --mode development` | patch +1             |
| `pnpm build:check`   | `node scripts/build.mjs --no-bump`          | なし                 |
| `pnpm version:show`  | 現在値の表示                                | なし                 |
| `pnpm version:patch` | 手動patch更新                               | patch +1             |
| `pnpm version:minor` | 手動minor更新                               | minor +1、patchを0へ |

例えば`2.2.22`から通常ビルドが成功すると`2.2.23`になります。これは例であり、現在値は`pnpm version:show`で確認してください。

ラッパーは`.version-build.lock`を排他的に取得し、Viteの起動前にpatchを1回だけ増やします。ロックはビルド全体の終了まで保持され、別のビルド・手動更新との同時実行を拒否します。Vite起動失敗やビルド失敗、処理可能な中断では、変更前の`version.json`へロールバックしてロックを解放します。強制終了や電源断でロックが残った場合は、実行中のビルドがないこととバージョンの状態を確認するまで削除しないでください。

`pnpm exec vite build`など、Viteを直接実行してラッパーを迂回するビルドはサポートしません。ロック、バージョン更新、失敗時復元が働かなくなるためです。

手動CLIによる更新も永続的な変更です。`version:patch`の直後に`build`を実行するとpatchが合計2回増えます。明示更新後の検証には`build:check`を使い、意図せず更新を重ねないでください。成功したローカルビルドの番号を残す場合は、必ず`version.json`をコミットします。後続の`main` CIも通常ビルドをするので、そこではさらに1回増えます。

通常構成のビルド出力は`.output/public`（公開アセット）と`.output/server`（サーバー/Worker）です。生成物はソースとしてコミットしません。

## 機能のお知らせは別管理

`src/lib/release-notes.ts`の人向けリリースノートは、アプリのビルド番号とは別に管理します。機能変更・修正を説明する場合だけ内容とお知らせ側のバージョンを更新してください。単なる再ビルドやCIのpatch更新で、新機能のお知らせを捏造したり、既読のお知らせを再表示したりしません。

## コミット・pushの基本

先に最新の`main`を取り込み、動作する状態を維持します。公開済みコミットのrebase・amend・squash、force pushは禁止です。Lovableのプロジェクト履歴を保持するため、取り込みはfast-forwardできる場合に行い、競合や分岐は通常の履歴を残す方法で解決します。

```sh
git switch main
git pull --ff-only origin main
```

日常の確認には`build:check`を使い、通常ビルドのpatch更新は`main` CIに任せると、ローカルとCIでの二重更新を避けられます。検証後、変更したファイルだけをstageし、機能追加は`feat:`、修正は`fix:`でコミットします。例:

```sh
git commit -m "fix: チャットの表示を修正"
git push origin main
```

Pull Requestを利用する場合も同じ規約で作業ブランチをpushし、検証結果を確認してから`main`へ取り込みます。公開済み履歴を書き換える取り込み方法は使いません。

## GitHub Actions CI

[ci.yml](../.github/workflows/ci.yml)は、`main`へのpushと`main`向けPull Requestで動きます。workflow/refごとのconcurrencyを設定し、`cancel-in-progress: false`で実行中の処理を途中キャンセルしません。ジョブには有限のタイムアウトがあります。

### Pull Request: 読み取り専用

`contents: read`でcheckoutし、Gitの認証情報を保持しません。`pnpm install --frozen-lockfile` → `test:version` → `test` → `typecheck` → `build:check`を実行します。バージョン更新やpushはせず、forkのPRにもSecretsを渡しません。`pull_request_target`は使用しません。

### main push: 検証とバージョン永続化

同じインストール・テスト・型チェックを実施し、検証ビルドの代わりに通常の`pnpm build`を1回実行します。Vite成功と出力ディレクトリを確認してから、`version.json`だけを次の形式でコミットし、`GITHUB_TOKEN`で`main`へ通常pushします。

```text
chore: bump app version to vX [skip ci]
```

`X`はビルド後の実際のバージョンです。生成物、ソース、リリースノートなどは自動コミットに含めません。`head_commit`のメッセージに`[skip ci]`があるpushはmainジョブの対象から除外し、再帰を防ぎます。

ビルド前・コミット前・push前にremoteの`main`がcheckout元の`GITHUB_SHA`と一致することを確認します。先行する別のpushでremoteが進んでいたら、明確なエラーで終了し、古いビルド結果をmergeしたり上書きしたりしません。最終pushもforceを使わないため、確認直後の競合はnon-fast-forwardとして拒否されます。古いSHAのジョブを再実行するのではなく、最新の`main`に対応するCIの結果を確認してください。

### 初回push後に確認すること

1. Actionsが有効で、lockfileを含む変更がpushされていること。
2. Repository Settings → Actions → General → Workflow permissionsで、必要に応じて**Read and write permissions**を許可すること。workflowのmainジョブは`contents: write`を要求しますが、組織ポリシーなどで制限される場合があります。
3. `main`のブランチ保護・rulesetがGitHub Actionsのバージョンコミットを許可すること。必須PRなどで拒否される場合は、リポジトリ管理者が適切な運用・許可を決めてください。CIは保護を迂回しません。
4. 実際のActions実行で検証成功、バージョンだけのコミット、push成功、再帰がないことを確認すること。設定ファイルの追加だけでは実行成功を保証しません。

このworkflowは**ビルド検証とバージョンの永続化だけ**を行います。デプロイ、公開、定期スケジュールは設定していません。公開アプリへの反映はLovable側の公開手順と実際のアプリで別途確認してください。
