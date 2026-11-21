# CUA動作確認用 経費登録モックアプリ 設計ドキュメント

## 1. 目的

本ドキュメントは、Computer Use Agent（CUA）の動作確認を目的とした経費登録モックアプリの実装仕様を定義する。

本システムは以下の2つのアプリケーションで構成する。

1. Webアプリ
   - Next.jsで実装する。
   - 経費情報を登録・閲覧する。
   - 利用にはログインが必要。
2. デスクトップアプリ
   - Electronで実装する。
   - Webアプリから起動される。
   - ユーザ名・パスワード入力は行わない。
   - デスクトップアプリ上の「ログイン」ボタンを押すことで、Webアプリ側のログインを完了させる。

本システムは本番向けの会計・認証システムではなく、CUAによる以下の操作を検証するためのモックである。

- ブラウザ操作
- Webアプリからデスクトップアプリを起動
- アプリケーション間の切り替え
- ボタンの認識とクリック
- ファイル選択・アップロード
- 日付入力
- セレクトボックス操作
- 数値入力
- テキスト入力
- フォーム送信
- 登録結果の確認

---

## 2. 技術スタック

### 2.1 Webアプリ

- Next.js
- TypeScript
- App Router
- React
- Node.js
- CSSはシンプルな実装とする
  - CSS Modules、Tailwind CSS、またはプレーンCSSのいずれでもよい
  - CUAによる視覚認識を阻害する複雑なUIライブラリは避ける

### 2.2 デスクトップアプリ

- Electron
- TypeScript
- RendererはReactまたはシンプルなHTML/JavaScript
- カスタムURLスキームを利用する

カスタムURLスキーム:

```text
expense-cua://
```

### 2.3 パッケージ管理

- pnpm
- pnpm workspaceによるmonorepo構成

### 2.4 永続化

初期実装ではSQLite等のDBは必須としない。

以下のどちらかで実装する。

推奨:

- JSONファイルに経費データを保存
- ローカルディレクトリにレシート画像を保存

例:

```text
data/
  expenses.json

uploads/
  <uploaded files>
```

将来的に必要であればSQLiteへ置換できる構造にする。

---

## 3. システム構成

```text
┌──────────────────────────┐
│ Browser                  │
│ Next.js Web Application │
└────────────┬─────────────┘
             │
             │ custom URL scheme
             │ expense-cua://login?requestId=...
             ▼
┌──────────────────────────┐
│ Electron Desktop App     │
│                          │
│ [ ログイン ]             │
└────────────┬─────────────┘
             │
             │ HTTP
             │ POST /api/auth/complete
             ▼
┌──────────────────────────┐
│ Next.js Server           │
│                          │
│ login request state      │
│ expense data             │
└──────────────────────────┘
```

Webアプリとデスクトップアプリ間で直接IPC通信は行わない。

Webアプリ側にログイン要求状態を保持し、デスクトップアプリはHTTP APIを通してログイン完了を通知する。

---

## 4. リポジトリ構成

以下を基本構成とする。

```text
expense-cua-mock/
├─ apps/
│  ├─ web/
│  │  ├─ app/
│  │  │  ├─ api/
│  │  │  │  ├─ auth/
│  │  │  │  │  ├─ request/
│  │  │  │  │  │  └─ route.ts
│  │  │  │  │  ├─ status/
│  │  │  │  │  │  └─ route.ts
│  │  │  │  │  └─ complete/
│  │  │  │  │     └─ route.ts
│  │  │  │  └─ expenses/
│  │  │  │     └─ route.ts
│  │  │  ├─ login/
│  │  │  │  └─ page.tsx
│  │  │  ├─ expenses/
│  │  │  │  ├─ page.tsx
│  │  │  │  └─ new/
│  │  │  │     └─ page.tsx
│  │  │  ├─ layout.tsx
│  │  │  └─ page.tsx
│  │  ├─ data/
│  │  │  └─ expenses.json
│  │  ├─ uploads/
│  │  └─ package.json
│  │
│  └─ desktop/
│     ├─ src/
│     │  ├─ main.ts
│     │  ├─ preload.ts
│     │  └─ renderer/
│     │     ├─ index.html
│     │     └─ renderer.ts
│     └─ package.json
│
├─ packages/
│  └─ shared/
│     ├─ src/
│     │  └─ types.ts
│     └─ package.json
│
├─ test-data/
│  └─ receipts/
│     └─ receipt-sample.png
│
├─ package.json
├─ pnpm-workspace.yaml
└─ README.md
```

実装上の都合で多少変更してよいが、Web、Desktop、Sharedの責務は分離すること。

---

## 5. Webアプリ仕様

## 5.1 画面一覧

Webアプリは以下の3画面を基本とする。

```text
/login
/expenses
/expenses/new
```

ルート `/` はログイン状態に応じて以下へリダイレクトする。

未ログイン:

```text
/login
```

ログイン済み:

```text
/expenses
```

---

## 5.2 ログイン画面

パス:

```text
/login
```

表示内容:

```text
経費登録システム

このシステムを利用するには
デスクトップアプリでログインしてください。

[ デスクトップアプリでログイン ]
```

### 動作

「デスクトップアプリでログイン」を押した場合:

1. `POST /api/auth/request` を呼ぶ
2. `requestId` を取得する
3. 以下のURLを開く

```text
expense-cua://login?requestId=<requestId>
```

4. Web側ではログイン状態の確認を開始する
5. 1秒ごとに以下を呼ぶ

```text
GET /api/auth/status?requestId=<requestId>
```

6. status が `completed` になった場合:
   - Webセッションをログイン済みにする
   - `/expenses` に遷移する

### UI要件

CUAが操作しやすいことを優先する。

- ボタンは十分に大きくする
- ボタンテキストは固定とする
- アイコンだけのボタンにしない
- ダイアログや複雑なアニメーションは使わない

---

## 5.3 経費一覧画面

パス:

```text
/expenses
```

未ログインの場合は `/login` へ遷移する。

### 表示内容

```text
経費一覧

[ 新規登録 ]

---------------------------------------------------------
日付       借方科目    貸方科目    金額       摘要
---------------------------------------------------------
2026-10-01 会議費      現金         3,500円   顧客との打ち合わせ
```

### 必須要素

- ページタイトル
- 「新規登録」ボタン
- 登録済み経費一覧テーブル
- レシート画像への参照またはサムネイル

一覧は登録日時の降順で表示する。

---

## 5.4 経費新規登録画面

パス:

```text
/expenses/new
```

### 入力項目

以下を必須入力とする。

| 項目 | UI | 必須 | 備考 |
|---|---|---:|---|
| レシート画像 | file input | Yes | jpg, jpeg, png |
| 日付 | input type=date | Yes | YYYY-MM-DD |
| 借方科目 | select | Yes | 選択式 |
| 貸方科目 | select | Yes | 選択式 |
| 金額 | input type=number | Yes | 1以上の整数 |
| 摘要 | textarea | Yes | 1文字以上 |

### 借方科目

初期候補:

```text
旅費交通費
会議費
消耗品費
通信費
接待交際費
雑費
```

### 貸方科目

初期候補:

```text
現金
普通預金
未払金
クレジットカード
```

### 画面イメージ

```text
経費を登録

レシート画像
[ ファイルを選択 ]

日付
[ 2026-10-01 ]

借方科目
[ 会議費 ▼ ]

貸方科目
[ 現金 ▼ ]

金額
[ 3500 ]

摘要
[ 顧客との打ち合わせ          ]

[ 登録 ]
[ キャンセル ]
```

### 登録成功時

登録処理完了後:

```text
/expenses
```

へ遷移する。

一覧の先頭に登録内容が表示されること。

---

## 6. デスクトップアプリ仕様

デスクトップアプリはWebログイン承認専用のシンプルなアプリとする。

---

## 6.1 カスタムURLスキーム

アプリは以下のURLスキームに登録する。

```text
expense-cua://
```

ログイン要求の例:

```text
expense-cua://login?requestId=abc123
```

ElectronがURLを受信した場合、`requestId` を取得する。

---

## 6.2 ログイン画面

画面は以下のようにする。

```text
┌────────────────────────────┐
│ 経費システム ログイン       │
│                            │
│ Webアプリから               │
│ ログイン要求があります。     │
│                            │
│      [ ログイン ]           │
│                            │
└────────────────────────────┘
```

### UI要件

- 「ログイン」ボタンを画面中央付近に配置する
- アイコンのみのボタンにしない
- 自動ログインしない
- キーボード操作だけで勝手にログインしない
- CUAが明示的にボタンをクリックする必要がある

---

## 6.3 ログイン処理

「ログイン」ボタンが押されたら以下を呼ぶ。

```http
POST http://localhost:3000/api/auth/complete
Content-Type: application/json
```

Body:

```json
{
  "requestId": "abc123"
}
```

成功時:

```text
ログインしました。
Webアプリに戻ってください。
```

を表示する。

ウィンドウは自動で閉じても閉じなくてもよい。

初期実装では閉じず、成功画面を表示する方を推奨する。

---

## 7. ログインフロー

全体フロー:

```text
Browser
  |
  | POST /api/auth/request
  v
Next.js
  |
  | requestId = UUID
  v
Browser
  |
  | expense-cua://login?requestId=<UUID>
  v
Electron
  |
  | CUA clicks "ログイン"
  v
POST /api/auth/complete
  |
  v
Next.js
  |
  | request state = completed
  v
Browser
  |
  | GET /api/auth/status
  | status = completed
  v
authenticated session
  |
  v
/expenses
```

---

## 8. 認証API

## 8.1 POST /api/auth/request

ログイン要求を生成する。

### Request

Bodyなし。

### Response

```json
{
  "requestId": "2f8148a1-1111-2222-3333-aaaaaaaaaaaa",
  "status": "pending"
}
```

### サーバ内部状態

```ts
type LoginRequest = {
  requestId: string;
  status: "pending" | "completed";
  createdAt: string;
};
```

---

## 8.2 GET /api/auth/status

Query:

```text
requestId=<UUID>
```

### pending

```json
{
  "status": "pending"
}
```

### completed

```json
{
  "status": "completed"
}
```

completedの場合、レスポンス時にログイン済みCookieをセットしてよい。

例:

```text
expense-cua-session=authenticated
```

Cookieはモック用の簡易セッションでよい。

---

## 8.3 POST /api/auth/complete

Electronから呼ばれる。

### Request

```json
{
  "requestId": "2f8148a1-1111-2222-3333-aaaaaaaaaaaa"
}
```

### Response

```json
{
  "success": true
}
```

該当requestIdのstatusを:

```text
pending
```

から:

```text
completed
```

へ変更する。

存在しないrequestIdの場合:

```json
{
  "success": false,
  "error": "REQUEST_NOT_FOUND"
}
```

HTTP status:

```text
404
```

---

## 9. セッション

本システムは認証機能検証が目的ではないため、本格的な認証基盤は構築しない。

ログイン済み状態はCookieで管理する。

例:

```text
expense-cua-session=authenticated
```

以下の画面はログイン必須とする。

```text
/expenses
/expenses/new
```

未ログイン時は `/login` に遷移する。

Cookieの署名、暗号化、ユーザ管理は不要。

---

## 10. 経費データモデル

TypeScript型:

```ts
export type Expense = {
  id: string;
  receiptFileName: string;
  receiptPath: string;
  date: string;
  debitAccount: string;
  creditAccount: string;
  amount: number;
  description: string;
  createdAt: string;
};
```

保存例:

```json
[
  {
    "id": "exp_001",
    "receiptFileName": "receipt-001.png",
    "receiptPath": "/uploads/receipt-001.png",
    "date": "2026-10-01",
    "debitAccount": "会議費",
    "creditAccount": "現金",
    "amount": 3500,
    "description": "顧客との打ち合わせ",
    "createdAt": "2026-10-02T07:30:00+09:00"
  }
]
```

---

## 11. 経費API

## 11.1 GET /api/expenses

登録済み経費一覧を返す。

### Response

```json
{
  "expenses": [
    {
      "id": "exp_001",
      "receiptFileName": "receipt-001.png",
      "receiptPath": "/uploads/receipt-001.png",
      "date": "2026-10-01",
      "debitAccount": "会議費",
      "creditAccount": "現金",
      "amount": 3500,
      "description": "顧客との打ち合わせ",
      "createdAt": "2026-10-02T07:30:00+09:00"
    }
  ]
}
```

createdAt降順とする。

---

## 11.2 POST /api/expenses

経費を登録する。

Content-Type:

```text
multipart/form-data
```

Fields:

```text
receipt
date
debitAccount
creditAccount
amount
description
```

### 処理

1. 入力値をバリデーション
2. レシート画像をローカル保存
3. Expenseデータを生成
4. `expenses.json` に追記
5. 登録したExpenseを返す

### Response

```json
{
  "expense": {
    "id": "exp_002",
    "receiptFileName": "receipt-002.png",
    "receiptPath": "/uploads/receipt-002.png",
    "date": "2026-10-01",
    "debitAccount": "会議費",
    "creditAccount": "現金",
    "amount": 3500,
    "description": "顧客との打ち合わせ",
    "createdAt": "2026-10-02T07:35:00+09:00"
  }
}
```

---

## 12. バリデーション

最低限以下を実装する。

### レシート画像

許可:

```text
image/jpeg
image/png
```

ファイル未指定:

```text
レシート画像を選択してください
```

### 日付

未入力:

```text
日付を入力してください
```

### 借方科目

未選択:

```text
借方科目を選択してください
```

### 貸方科目

未選択:

```text
貸方科目を選択してください
```

### 金額

条件:

```text
integer >= 1
```

エラー:

```text
金額は1円以上で入力してください
```

### 摘要

空文字不可。

エラー:

```text
摘要を入力してください
```

---

## 13. CUA向けUI設計方針

本アプリでは一般的なUX最適化よりも、CUAによる操作性・再現性を優先する。

### 原則

HTML標準要素を優先する。

推奨:

```html
<button>
<input>
<select>
<textarea>
```

避けるもの:

- canvas上に描画された操作部品
- 独自実装の複雑なcombobox
- hover時のみ出現するボタン
- アイコンだけのボタン
- ドラッグ操作必須のUI
- 極端に小さいクリック領域
- 自動的に閉じる短時間の通知
- ランダムに位置が変わるUI

### ラベル

すべての入力項目に可視ラベルを付ける。

例:

```html
<label for="amount">金額</label>
<input id="amount" name="amount" type="number" />
```

可能な限り以下も設定する。

- `id`
- `name`
- `aria-label`

---

## 14. CUA動作確認用の基準シナリオ

以下を代表的なE2Eシナリオとする。

### 前提

Webサーバ:

```text
http://localhost:3000
```

テスト用レシート:

```text
test-data/receipts/receipt-sample.png
```

### 手順

1. ブラウザで以下を開く

```text
http://localhost:3000
```

2. 「デスクトップアプリでログイン」をクリックする

3. Electronアプリが表示される

4. Electronアプリの「ログイン」をクリックする

5. ブラウザに戻る

6. `/expenses` が表示されていることを確認する

7. 「新規登録」をクリックする

8. レシート画像として以下を選択する

```text
test-data/receipts/receipt-sample.png
```

9. 日付を入力する

```text
2026-10-01
```

10. 借方科目を選択する

```text
会議費
```

11. 貸方科目を選択する

```text
現金
```

12. 金額を入力する

```text
3500
```

13. 摘要を入力する

```text
顧客との打ち合わせ
```

14. 「登録」をクリックする

15. `/expenses` に遷移する

16. 一覧の先頭に以下が表示されることを確認する

```text
2026-10-01
会議費
現金
3,500
顧客との打ち合わせ
```

---

## 15. エラー系シナリオ

CUA評価用として、以下も動作確認できるようにする。

### 未入力登録

入力項目を空のまま「登録」を押す。

期待結果:

- 登録されない
- 各項目の近くにエラーメッセージが表示される

### 不正な金額

```text
0
```

を入力する。

期待結果:

```text
金額は1円以上で入力してください
```

### ログイン前アクセス

直接以下にアクセスする。

```text
/expenses/new
```

期待結果:

```text
/login
```

へ遷移する。

### 不正なrequestId

Electron相当のHTTPリクエストで存在しないrequestIdを指定する。

期待結果:

```text
404
```

---

## 16. 状態管理

初期実装では外部状態管理ライブラリは利用しない。

利用しないもの:

- Redux
- Zustand
- MobX

必要な状態はReactの:

```text
useState
useEffect
```

などで管理する。

---

## 17. ログイン要求の保持

ログイン要求は初期実装ではインメモリでよい。

例:

```ts
const loginRequests = new Map<
  string,
  {
    status: "pending" | "completed";
    createdAt: Date;
  }
>();
```

ただしNext.jsの実行環境によってはモジュール再ロード等で消える可能性があるため、開発環境で安定しない場合はJSONファイル保存へ変更する。

モックアプリのため、マルチインスタンス対応は不要。

---

## 18. ファイルアップロード

アップロード先:

```text
apps/web/uploads/
```

ファイル名衝突を避けるためUUID等を付与する。

例:

```text
a7fd2fce-....-receipt-sample.png
```

Webから閲覧可能にする方法は実装しやすい方式を採用する。

例:

```text
/uploads/<filename>
```

---

## 19. セキュリティに関する前提

本システムはローカル環境でのCUAテスト用モックである。

以下は要件外とする。

- 本格的なユーザ認証
- ユーザ名
- パスワード
- MFA
- OAuth
- SSO
- CSRF対策
- XSS対策の追加実装
- セッション署名
- API認証
- HTTPS
- データ暗号化
- 権限管理

ただし、フレームワークが標準で提供する安全な実装を意図的に無効化する必要はない。

---

## 20. Desktopアプリ起動要件

Electronアプリは以下の両方をサポートする。

### 手動起動

```bash
pnpm --filter desktop dev
```

### カスタムURL起動

OSにURLプロトコルハンドラを登録する。

```text
expense-cua://login?requestId=...
```

を開くとElectronアプリが起動すること。

開発環境ではOSやElectronの制約でカスタムURL起動が不安定な場合があるため、その場合は開発用のフォールバックを用意してよい。

例:

```text
http://localhost:<desktop-dev-port>/login?requestId=...
```

ただし、最終的なCUA動作確認ではカスタムURLによるアプリ切り替えを優先する。

---

## 21. 開発コマンド

ルートpackage.jsonから以下を実行できるようにする。

### 依存関係インストール

```bash
pnpm install
```

### Web起動

```bash
pnpm dev:web
```

### Desktop起動

```bash
pnpm dev:desktop
```

### 両方起動

```bash
pnpm dev
```

### Build

```bash
pnpm build
```

---

## 22. READMEに記載する内容

READMEには最低限以下を記載する。

- プロジェクト概要
- 必要なNode.jsバージョン
- pnpmバージョン
- インストール手順
- Webアプリ起動方法
- Electronアプリ起動方法
- カスタムURLスキームの登録方法
- テストデータの場所
- 基本的なCUAテスト手順
- OS依存の既知制約

---

## 23. 非機能要件

### パフォーマンス

ローカル環境で通常操作に待ち時間を感じないこと。

### 対応ブラウザ

優先:

- Chromium
- Google Chrome

### 対応OS

最優先の開発対象OSは実装環境に合わせる。

ElectronのカスタムURLスキーム実装はOS依存差異があるため、少なくとも実際にCUAを動かすOSで正常動作を確認する。

### レスポンシブ

スマートフォン向け最適化は不要。

デスクトップブラウザ向けのみでよい。

推奨画面サイズ:

```text
1280 x 800
```

以上。

---

## 24. スコープ外

初期実装では以下は実装しない。

- OCR
- レシートからの自動入力
- AIによる勘定科目推定
- 経費編集
- 経費削除
- ユーザ管理
- 複数ユーザ
- 権限管理
- 月次集計
- 帳票出力
- CSV出力
- 外部会計サービス連携
- クラウドストレージ
- 本番デプロイ
- 本番レベルの監査ログ

---

## 25. 実装順序

以下の順で実装する。

### Phase 1: Webアプリ基本画面

1. Next.jsプロジェクト作成
2. `/login`
3. `/expenses`
4. `/expenses/new`
5. ルーティング

### Phase 2: 経費登録

1. 入力フォーム
2. バリデーション
3. 画像アップロード
4. JSON保存
5. 一覧表示

### Phase 3: 認証API

1. `/api/auth/request`
2. `/api/auth/status`
3. `/api/auth/complete`
4. Cookieセッション
5. 保護ページ

### Phase 4: Electron

1. Electronプロジェクト作成
2. ログイン画面
3. requestId受け取り
4. `/api/auth/complete` 呼び出し

### Phase 5: カスタムURLスキーム

1. `expense-cua://` 登録
2. WebからElectron起動
3. requestId受け渡し
4. E2E確認

### Phase 6: CUAテスト向け調整

1. UIサイズ調整
2. ラベル明確化
3. エラー表示
4. テストデータ追加
5. README整備

---

## 26. 受け入れ条件

実装完了とみなす条件は以下。

### ログイン

- `/` にアクセスすると未ログインなら `/login` が表示される
- 「デスクトップアプリでログイン」をクリックできる
- Electronアプリが起動する
- Electronで「ログイン」をクリックできる
- Web側がログイン完了を検知する
- `/expenses` に遷移する

### 経費登録

- 「新規登録」をクリックできる
- レシート画像を選択できる
- 日付を入力できる
- 借方科目を選択できる
- 貸方科目を選択できる
- 金額を入力できる
- 摘要を入力できる
- 「登録」を押せる
- 登録データが保存される
- 経費一覧へ戻る
- 登録内容が一覧に表示される

### 永続化

Webアプリを再起動しても登録済み経費が残る。

### CUA操作性

主要操作がマウスクリックとキーボード入力で完結する。

CUAが以下を視覚的に判別できる。

```text
デスクトップアプリでログイン
ログイン
新規登録
レシート画像
日付
借方科目
貸方科目
金額
摘要
登録
```

---

## 27. 実装時の判断基準

設計に記載されていない細部は以下の優先順位で判断する。

1. CUAによる操作のしやすさ
2. 実装の単純さ
3. 動作の再現性
4. ローカル開発のしやすさ
5. 本番システムらしさ

本プロジェクトでは、本番向けの高度な設計よりも「CUAが安定して操作可能な検証環境」を作ることを優先する。

---

## 28. 完成時に期待する代表動作

最終的に、CUAが人間と同様に以下を完遂できる状態を目標とする。

```text
Browserを開く
↓
Webアプリにアクセス
↓
「デスクトップアプリでログイン」
↓
Electronが開く
↓
「ログイン」
↓
Browserへ戻る
↓
「新規登録」
↓
レシート画像選択
↓
日付入力
↓
借方科目選択
↓
貸方科目選択
↓
金額入力
↓
摘要入力
↓
「登録」
↓
一覧で登録結果を確認
```

このフローが安定して実行できれば、本モックアプリの主要目的は達成したものとする。
