# Teams 連携 CUA オーケストレーター

Teams の指定チャットと SQLite を通じて CUA の依頼を処理します。Windows、Node.js 22.13 以降、Microsoft Edge、PowerShell 5.1、Codex、uvx と Windows MCP が必要です。

## セットアップ

```powershell
npm install
Copy-Item config.example.toml config.local.toml
```

`config.local.toml` の Node.js、`src/codex-cli.js`、Codex、uvx の絶対パスを実環境に合わせます。`storage_root`、`database_path` は設定ファイルからの相対パスです。`poll_interval_seconds` は周回終了後の待機時間で、省略時は 10 秒です。SQLite の DB とテーブルは初回起動時に作成します。既存 DB の移行は行いません。

`ms-teams-messaging-config.json` に対象チャットの `chatName` と `chatId` を設定し、対象を Teams のチャット一覧に表示してください。

```powershell
npm run login
npm start
```

ログイン用 Edge で Teams にサインインし、完了後にブラウザーを閉じます。認証情報は `data/msedge_profile` に保存されます。有効期限切れの場合は再度ログインしてください。実行時も同じプロファイルを使用するため、同時に別の Edge で開かないでください。

## 動作と終了

起動時にルートの `running.lock` を作成します。既に存在する場合は起動しません。未投稿メッセージをすべて投稿し、Teams 受信を登録し、処理待ちの依頼を最大 1 ターン実行した後、指定秒数待って繰り返します。生成した送信メッセージは次の周回で投稿します。`running.lock` を削除すると実行中の処理の完了後に終了します。異常終了後に lock が残った場合は、プロセスが停止していることを確認して削除してください。Teams、DB などのエラー時は終了します。処理中の異常終了からの自動復旧はありません。

受信対象は `【新規】依頼内容` または `【ReqID:依頼UUID】追加情報` です。新規依頼は UUID を採番して依頼と受信メッセージを同時に登録します。ReqID は既存の受信メッセージに存在する必要があります。完了、対象外、取消、失敗の依頼への追加は登録しますが処理しません。初回は対象となる最新 1 件、以降は最大 25 件を取得します。上限を超えた古い未登録分は取得されません。登録後の編集・削除は反映しません。

Teams の添付は受信時に取得して DB に保存し、送信時には DB 内のファイルをアップロードします。画像の元の名前を取得できない場合は画像形式に応じた名前を付けます。送信ファイルはフォルダー名を除いた名前で添付するため、同名のファイルがある場合は送信を停止します。添付操作は画面の内部構造に依存し、Teams の変更や読み込み遅延に影響されます。Teams への投稿後、DB 更新前に停止すると再起動時に重複投稿される可能性があります。

`npm run messages` でメッセージを表示できます。`npm run intake -- --help` でローカルからの依頼登録方法を表示します。`npm test` は単体・SQLite 統合テストを実行します。`docs` 内の旧設計資料は移植元の記録であり、現在の DB 設計とは異なります。

## Codex のログ

標準の `src/codex-cli.js` を使用すると、起動ごとに `logs/stage1/` または `logs/stage2/` の下に日時と UUID のディレクトリが作成されます。`events.jsonl` は Codex の JSON イベント、`stderr.log` は標準エラー、`lifecycle.jsonl` は開始・終了または起動失敗を記録します。開始イベントの `request_id`、`turn_no`、`context` で依頼や stage2 の呼び出しを特定できます。実行中もファイルを参照できます。強制終了やタイムアウト時は終了イベントが残らない場合があります。

ログには依頼内容、ツールの入出力、画面上の情報などが含まれる可能性があります。アクセス権と保存期間を運用環境で管理してください。ログは Git の管理対象外で、自動削除されません。独自の stage コマンドを使う場合、そのコマンドのログはここには記録されません。
