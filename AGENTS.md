<!-- LOVABLE:BEGIN -->

> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.

<!-- LOVABLE:END -->

- Signed-in pages live under src/routes/_authenticated (client-only gate); friend lookup by code goes through the send_friend_request SQL function so profiles stay private.
- Calls use WebRTC mesh with signaling over a Realtime broadcast/presence channel `call-<id>`; the lower user id sends the offer.
- Push notifications: `public/push-sw.js` is a messaging-only service worker (no page caching); senders' apps call `notifyEvent` after an event and the server (`src/lib/push.server.ts`) applies the recipient's settings and per-friend mutes before sending. Why: no pg_net, and the sender is the one who knows the event happened.
- Scheduled messages are delivered by `deliverDueScheduled` (src/lib/scheduled.functions.ts), run each minute by open apps (AppShell); no cron. Why: must stay free.
- Online status uses one Realtime presence channel `online-users` keyed by user id; `watchOnline` (src/lib/presence.ts) tracks only while the page is visible and untracks on hide/close, and AppShell calls the `touch_last_seen` SQL function when a user goes online, when they go offline, and every 5 minutes while the page stays in front (the only DB write for presence; call it with `.then`, the builder is lazy). Why: the user wants a hidden or closed site to count as offline and coming online to count as signing in.
- Unread red dot on the app icon: src/lib/app-badge.ts (Badging API + favicon dot + title count), and push-sw.js sets the badge on push. Why: matches LINE-like behaviour on installed and tab apps.
- Main navigation is the fixed bottom tab bar in AppShell (friends / chats / online / settings).
- Public entry pages resume the generated client's persisted session after hydration; the managed authenticated layout remains the access gate. Why: reopening should reach chats without duplicating session storage or weakening access checks.
- Direct and group conversations use the shared ChatDateSeparator and viewer-local calendar dates. Why: date boundaries must agree with displayed message times across both chat types.
- Admin screen `/admin`: opened by typing the admin code in the friend-code box (any non-10-digit number goes to `checkAdminCode`, which says yes only when the caller is an admin AND it matches `admin_settings.entry_code`; everyone else gets the ordinary 10-digit message), but the account list comes from `getAdminAccounts` (src/lib/admin.functions.ts), which checks the `admin` role in `user_roles` on the server. Why: the code alone is not a secret, so access must never depend on it.
- Admin access is granted/removed from `/admin` via `setAccountAdmin` → `setAdminAs` (src/lib/admin.server.ts), which re-checks the caller's admin role and refuses removing your own. Why: role writes use the service client, so the check must sit next to it and admins must not lock themselves out.
- `admin_settings` (single row, service-role only) holds the admin entry code and a salted SHA-256 of the change password; `changeAdminCode` → `changeEntryCodeAs` requires the admin role AND that password. Never put either value in client code or store the change password in plain text. Why: the user wants the code changeable only by someone who knows the change password.
- "Last sign-in" is the later of the account's sign-in time and `user_activity.last_seen_at` (no client access; written by `touch_last_seen`). Friends get it only from the `get_friends_last_sign_in` SQL function (accepted, non-blocked friends of the caller) and `/admin` from `listAccounts` via `latestOf`; both format it with `lastSignInAgo` in src/lib/admin.ts. Why: sign-in times live with the accounts, which the app must not read directly.
- Reactions and pins: `message_reactions` (one row per user/emoji, targets a direct OR a group message) and `chat_pins` (per user); client logic lives in src/lib/chat-extras.ts and UI in src/components/ChatExtras.tsx, shared by both chat types. Why: direct and group chats must behave the same, and the emoji list is enforced by a DB check that must match `REACTION_EMOJIS`.
- Account switching: src/lib/accounts.ts keeps the device's saved accounts (session keys) in localStorage, refreshed by the single root `onAuthStateChange` listener; switching is `setSession` + full page reload (src/components/AccountSwitcher.tsx), and adding one opens `/auth?add=true` without signing out. Why: signing out would end the saved account's session, and a reload guarantees no data from the previous account stays on screen.
- Account deletion: settings → `deleteMyAccount` → `deleteAccountAs` (src/lib/account.server.ts) runs the service-only `delete_account_data` SQL function, removes stored files, then deletes the sign-in; it refuses the only admin. A new table holding user ids must be added to that SQL function. Why: app tables have no foreign keys to accounts, so nothing is removed automatically.
- Voice messages: in-browser Whisper + extractive summary (src/lib/voice-summary.ts), cached in localStorage. Why: stay free.
- Group weekly summaries: on-device extractive (src/lib/weekly-summary.ts). Why: stay free.

## このプロジェクトの開発ルール

既存の基本構造と画面デザインを維持する。機能単位の変更は`feat: 機能の説明`、不具合修正は`fix: 修正の説明`、開発基盤は`chore:`など、内容が伝わるコミットに分ける。ひと区切りごとに必要な検証を行い、コミット・プッシュできる状態を維持する。GitHub反映先は`kjfjfjfrjfjrjrjf/message10-f4ef8372`の`main`。公開済み履歴を変更する操作や強制プッシュは禁止。

アプリの表示用バージョンは`version.json`を唯一の正とする。通常の更新ビルドには`pnpm build`または`pnpm build:dev`を使い、成功ごとにパッチ番号を1つ上げる。直接`vite build`を呼び出して自動更新を回避しない。検証だけは`pnpm build:check`で番号を保持する。更新された`version.json`も変更とともにコミットする。

機能の説明は`src/lib/release-notes.ts`に追加する。ビルド番号と機能更新の番号は独立しているため、再ビルドだけで説明や既読状態を書き換えない。アプリの表示は`src/lib/app-version.ts`経由で統一する。

秘密情報やサービスロール鍵はGitに追加せず、`VITE_*`に設定しない。`.env.example`は値のないテンプレートとして扱う。詳しい手順は`docs/development.md`を参照する。
