# CUA動作確認用 経費登録モックアプリ

設計書 [cua-expense-mock-design.md](./cua-expense-mock-design.md) に沿った、Next.js WebアプリとElectronログイン承認アプリです。標準HTMLフォームで経費を登録し、JSONとローカル画像ファイルに保存します。

## 必要環境

- Node.js 22以上（この環境では24.21.0）
- pnpm 10.28.2（packageManagerで固定）
- Chromium / Google Chrome
- Electron用のGUIデスクトップ環境

```bash
corepack enable
pnpm install
pnpm dev:web
```

Webは http://localhost:3000 です。別ターミナルで起動します。

```bash
pnpm dev:desktop
```

`pnpm dev` は両方を同時起動します。`pnpm --filter desktop dev` も利用できます。

## カスタムURLスキーム

### Linux

GUIデスクトップの通常ユーザーで以下を実行します。`xdg-mime` が必要です。

```bash
pnpm register:protocol
```

ユーザーの `~/.local/share/applications/expense-cua.desktop` を作り、`expense-cua://` ハンドラを登録します。ブラウザで「デスクトップアプリでログイン」をクリックし、外部アプリの起動を許可してください。アプリが終了していてもURLから起動でき、起動済みなら同じウィンドウに要求が届きます。

### Windows

`pnpm dev:desktop` 初回起動時にElectronの `setAsDefaultProtocolClient` で実行ファイルとアプリのパスを登録します。Webも同じWindows環境で実行してください。

### macOS

開発用の `electron .` はOSのURLハンドラとして登録できません。カスタムURLを使う場合は `pnpm --filter desktop package` で `.app` を生成し、起動して登録してください。成果物は `apps/desktop/release` に生成します。

### 開発用フォールバック

OSのプロトコル連携が使えない環境では、Electronを次のように起動します。

```bash
DESKTOP_DEV_BRIDGE=1 pnpm dev:desktop
```

Webのログインボタンを押した後、ブラウザの開発ツールのNetworkタブにある `/api/auth/request` レスポンスの `requestId` を使い、以下を開きます。

```text
http://127.0.0.1:3001/login?requestId=<requestId>
```

これはElectronに要求を渡すだけです。Electronの「ログイン」をマウスでクリックすると、Webに戻って経費一覧が表示されます。CLIから `pnpm --filter desktop exec electron . 'expense-cua://login?requestId=<requestId>'` で渡すこともできます。

## 基本CUAシナリオ

1. Webで「デスクトップアプリでログイン」をクリック。
2. Electronで「ログイン」をマウスクリック（自動承認・キーボードだけでの承認はしません）。
3. Webの経費一覧で「新規登録」をクリック。
4. `test-data/receipts/receipt-sample.png` を選択。
5. 日付 `2026-10-01`、借方 `会議費`、貸方 `現金`、金額 `3500`、摘要 `顧客との打ち合わせ` を入力。
6. 「登録」をクリックし、一覧先頭と「レシートを表示」で結果を確認。

空フォーム送信時は各項目の近くにエラーを表示します。画像はJPEG/PNG・10MBまで、金額は1以上の整数です。ログイン要求は10分で期限切れになり、Cookieセッションは24時間です。

## 保存先と設定

- `apps/web/data/expenses.json`: 経費データ（初期状態は空）
- `apps/web/data/login-requests.json`: 再ロードをまたぐログイン要求
- `apps/web/uploads/`: UUID名で保存したレシート
- `EXPENSE_STORAGE_DIR`: Webの保存ルートを変更（配下にdata/uploadsを作成）
- `WEB_APP_URL`: Electronから接続するWeb URL（既定 `http://localhost:3000`）

Web再起動後も経費は残ります。経費JSONは一時ファイルからの置換とプロセス内キューで保存します。単一Webインスタンスで使用してください。本番運用向けの認証はスコープ外です。

## ビルドと検証

```bash
pnpm build
pnpm typecheck
pnpm exec playwright install chromium
pnpm test
```

このワークスペースのファイルシステムに対応するため、開発・ビルドはWebpackを使用しています。

`pnpm --filter web start` でビルド済みWebを起動します。ブラウザテストは `/tmp/expense-cua-e2e` の独立データを使用し、Electronの完了通知をHTTPで再現してWebフローを検証します。Electron画面のクリック承認はブラウザでIPCを模擬して検証します。GUIとOSプロトコル連携は上記CUAシナリオで別途確認してください。テスト用Webは3000番を使うため既存Webを停止して実行します。

## OS・コンテナの制約

GUIのないコンテナではElectronウィンドウを表示できません。LinuxではGTK/NSS等のElectron依存ライブラリ、DISPLAY/Wayland、xdg-utilsが必要です。rootでのElectron起動は標準サンドボックスの制約があるため、デスクトップの通常ユーザーで実行してください。ホストのブラウザからコンテナ内のElectronへOSカスタムURLで起動することはできません。WebとElectronを同じデスクトップOSで実行する構成を推奨します。

既存の `.devcontainer` は開発環境設定として残しています。
