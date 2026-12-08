# 本番DB 変更計画（適用前の確認）

## 調査結果（本番DBで確認済み）
- 適用済みの変更履歴は 0000〜0004 の5件。`0005_group_codes_join_requests.sql` はリポジトリにあるが履歴一覧に載っておらず、**本番DBには未適用**。
- 本番に存在：get_my_group_invites / get_group_pending_invites / invite_group_members / respond_group_invite / cancel_group_invite（すべて SECURITY DEFINER・search_path=public）。
- 本番に**存在しない**：request_group_join / get_group_join_requests / respond_group_join_request / kick_group_member（＝アプリのグループコード参加・キックは現在エラーになる）。
- call_invites 更新ポリシー：本人なら status は制限されるが call_id は自由に変えられる。
- deliver_scheduled_messages：先に予約行を DELETE し、送信失敗は `EXCEPTION WHEN others THEN NULL` で握りつぶす。
- verify_call_passcode：件数確認→記録の間にロックなし。

## 0005 をそのまま適用しない理由
- create_group を「招待なしで直接メンバー追加」に戻してしまう（現在の招待制が壊れる）。
- make_group_code が gen_random_bytes を search_path=public で呼ぶため失敗する。
- UNIQUE(group_id, requester_id, status) により、2回却下された人が再申請できない。
→ 0005 の内容を修正した上で、新しい変更として適用する。0005 ファイルは履歴外なので実行されない（削除はしない）。

## 変更内容（1回の新しいDB変更）
1. 通話招待：BEFORE UPDATE トリガー `guard_call_invite_update` を追加。call_id / user_id / created_at の変更を拒否し、status は joined/rejected/left/ringing のみ。既存ポリシー（招待先本人のみ更新可）は維持。
2. 予約メッセージ：送信成功時のみ予約行を削除。失敗時は行を残し `attempts`+1・`last_error` を記録（再試行可能、10回失敗で `failed_at` を付けて停止・表示用に残す）。友だちでない場合は送信せず `failed_at` を付けて残す。重複防止は FOR UPDATE SKIP LOCKED＋同一トランザクション内で「送信→削除」により保証。scheduled_messages に列3つ追加（既存行に影響なし）。
3. パスコード：verify_call_passcode 冒頭で `pg_advisory_xact_lock(hashtext(call_id||user_id))` を取り、同じ人・同じ通話の試行を直列化。成功判定・call_access は変更なし。
4. グループ参加：group_code 列・group_join_requests 表・4つのRPCを追加（作成者=管理者の確認、メンバー50人上限をロック付きで、却下後の再申請可、anon から実行権限を外す、search_path=public で extensions は明示指定）。create_group は**変更しない**。既存グループには自動でコードを付与。

## 影響
- データ削除なし。既存の画面・通話・トークの動作は変わらない。予約メッセージは失敗時に消えなくなる。

## ロールバック方法
- 新しい変更で元に戻す：トリガー削除、deliver_scheduled_messages と verify_call_passcode を現在の定義に戻す（現在の定義は保存済み）。追加した列・表・関数は使われなくなるだけで残してよい。

## 確認テスト（適用後）
- 招待先が call_id を変更→拒否、無関係ユーザーの更新→0件。
- 予約：失敗させて行が残る・再実行で1通だけ届く・友だち解除で送られない。
- パスコード：同時10リクエストで記録が5件を超えない。
- グループRPC：非メンバー・非作成者・未ログインで拒否、正規ユーザーで成功。
- typecheck / lint / build / 関連テスト、v2.3.13 と更新履歴。

## 注意
依頼文のURLのプロジェクトIDは、いま作業中のこのプロジェクトと異なる可能性があります。上記はこのプロジェクトのDBの調査結果です。
