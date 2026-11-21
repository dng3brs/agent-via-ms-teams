"use strict";

const scenarios = (() => {
  const initial = [
    {
      label: "チャット", title: "Teams に依頼を送る",
      description: "「【新規】備品を申請したい」がチャットに届きました。まだ SQLite に依頼は存在しません。",
      request: "未登録", turn: "—", reply: "なし", source: "teams/logic.js", symbol: "parseMessage",
    },
    {
      label: "受信登録", title: "依頼 ID を発行して保存する",
      description: "周回 1 の受信処理で UUID を発行し、依頼と受信本文を登録します。受信行の turn_no は NULL です。",
      request: "pending", turn: "—", reply: "なし", source: "teams/index.js", symbol: "registerInbound",
    },
    {
      label: "実行", title: "受信をターン 1 の入力にする",
      description: "同じ周回でターン 1 を作り、入力を作業フォルダーに配置します。Stage 1 を起動し、必要に応じて Stage 2 に画面操作を委譲します。",
      request: "running", turn: "1", reply: "なし", source: "orchestrator.js", symbol: "runOnce",
    },
  ];
  const finalized = {
    label: "結果確定", title: "完了と返信を SQLite に記録する",
    description: "成果物の検査を通過しました。依頼を completed にし、返信を投稿待ちとして保存します。",
    request: "completed", turn: "1", reply: "投稿待ち", source: "completion.js", symbol: "finishTurn",
  };
  const posted = {
    label: "返信", title: "次の周回で Teams に返信する",
    description: "周回 2 の最初に返信を投稿します。画面で投稿済みのメッセージを確認してから DB を posted に更新します。",
    request: "completed", turn: "1", reply: "投稿済み", source: "teams/outbound.js", symbol: "postPending",
  };
  return {
    complete: [...initial, finalized, posted],
    waiting: [
      ...initial,
      {
        ...finalized, label: "追加確認", title: "部署を尋ねる返信を登録する",
        description: "部署の情報が必要です。依頼を waiting に更新し、「部署を教えてください」を送信待ちにします。",
        request: "waiting",
      },
      {
        ...posted, label: "確認を投稿", title: "確認メッセージを投稿する",
        description: "周回 2 で確認を投稿します。未処理の受信がない間、依頼は waiting のままです。",
        request: "waiting", reply: "確認を投稿済み",
      },
      {
        ...initial[1], label: "追加受信", title: "同じ ID で追加情報を受け取る",
        description: "後続の周回で「【ReqID:11111111-1111-4111-8111-111111111111】部署は総務です」を登録します。例の UUID は最初に発行された依頼 ID です。",
        request: "waiting", turn: "1 終了", reply: "確認を投稿済み",
      },
      {
        ...initial[2], label: "再開", title: "ターン 2 を始める",
        description: "未割当の追加情報があるため、waiting の依頼が選ばれます。ターン 1 の履歴を参照しながら新しい入力を処理します。",
        turn: "2", reply: "確認を投稿済み", source: "queue.js", symbol: "startNextTurn",
      },
      { ...finalized, turn: "2" },
      {
        ...posted, turn: "2",
        description: "ターン 2 の完了返信を、処理が終わった次の周回で投稿します。",
      },
    ],
    failure: [
      ...initial,
      {
        ...finalized, label: "検査失敗", title: "必須の返信本文が見つからない",
        description: "Stage 1 の終了コードは 0 ですが、send_message が true なのに output/message.md がありません。ターンに invalid_artifacts を記録し、依頼を failed にします。",
        request: "failed", reply: "登録なし",
      },
    ],
  };
})();

const files = [
  ["main.js", "main", "設定を読み、ロックと Teams の送受信を管理する主ループ。", "overview"],
  ["orchestrator.js", "Orchestrator.runOnce", "DB から 1 ターンを選び、準備・実行・確定をつなぐ。", "overview"],
  ["teams/index.js", "selectChat / teamsCycle / registerInbound", "対象チャットの選択、送信と受信の順序、メッセージと添付の保存。", "journey"],
  ["teams/logic.js", "parseMessage / collect / japanTime", "Teams 本文の接頭辞、受信対象と走査の停止条件、日本時間への変換。", "journey"],
  ["teams/outbound.js", "postPending / sendOnTeams", "投稿待ちを順番に送り、Teams 上の確認後に投稿済みに更新。", "journey"],
  ["teams/attachments.js", "downloadAttachments / uploadAttachments", "Teams 上のメッセージと添付バイト列の相互変換。", "journey"],
  ["database.js", "connect / migrate", "SQLite の接続とテーブル・索引の初期化。", "storage"],
  ["queue.js", "createRequest / receive / getMessages / startNextTurn", "依頼と受信の登録、メッセージ取得、ターンの選出。", "storage"],
  ["turns.js", "transition / isCandidate / parseStatus", "状態遷移の補助ルールと status.json の検証。", "storage"],
  ["context.js", "prepareTurn / safeFilename / plainTree", "入力・添付・共通指示を作業フォルダーに配置し、パスを検査。", "agent"],
  ["stage1.js", "Stage1Agent.run", "マニフェストを作り、エージェントのスキル確定や委譲をホストで処理。", "agent"],
  ["skills.js", "discoverSkills / fixedSkill / fixSkill", "スキルのメタデータを検査し、選択された手順書を依頼に固定。", "agent"],
  ["cua.js", "dispatch / delegate / callError", "Stage 2 への画面操作の委譲、呼び出しの整合性と結果の確認。", "agent"],
  ["completion.js", "endTurn / finishTurn", "成果物とプロセス結果を検査し、依頼の状態・返信・添付を保存。", "agent"],
  ["config.js", "loadSettings", "TOML 設定の検査、相対パスの解決と待機時間の既定値。", "operations"],
  ["processes.js", "runProcess / runWindows", "子プロセスの起動とタイムアウト。Windows では Job Object を使う。", "operations"],
  ["codex-cli.js", "buildCommand / runLogged", "標準 Codex CLI の起動引数を構築し、イベントとエラーを記録。", "operations"],
  ["intake.js", "main", "ローカル CLI から依頼や受信メッセージを登録。", "operations"],
  ["teams/common.js", "config / launch / openDb", "Teams のチャット設定、Edge プロファイル、DB 接続の共通処理。", "operations"],
  ["teams/login.js", "launch", "Teams のログイン用に永続プロファイルで Edge を開く。", "operations"],
  ["teams/messages.js", "", "設定された SQLite からメッセージを読み、JSON で表示。", "operations"],
];

const get = (id) => document.getElementById(id);
const scenario = get("scenario");
const timeline = get("timeline");
const previous = get("previous");
const next = get("next");
const reset = get("reset");
let stepIndex = 0;

function renderStep() {
  const steps = scenarios[scenario.value];
  const step = steps[stepIndex];
  for (const [id, value] of [
    ["step-meta", `段階 ${stepIndex + 1} / ${steps.length}`],
    ["step-title", step.title], ["step-text", step.description],
    ["request-state", step.request], ["turn-number", step.turn], ["reply-state", step.reply],
  ]) {
    get(id).textContent = value;
  }
  const link = get("step-source");
  link.href = "../src/" + step.source;
  link.textContent = step.source + " · " + step.symbol;
  for (const [index, item] of Array.from(timeline.children).entries()) {
    const button = item.firstElementChild;
    if (index === stepIndex) button.setAttribute("aria-current", "step");
    else button.removeAttribute("aria-current");
  }
  previous.disabled = stepIndex === 0;
  next.disabled = stepIndex === steps.length - 1;
  reset.disabled = stepIndex === 0;
}

function renderTimeline() {
  stepIndex = 0;
  timeline.replaceChildren(...scenarios[scenario.value].map((step, index) => {
    const item = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = step.label;
    button.addEventListener("click", () => {
      stepIndex = index;
      renderStep();
    });
    item.append(button);
    return item;
  }));
  renderStep();
}

scenario.addEventListener("change", renderTimeline);
reset.addEventListener("click", () => {
  stepIndex = 0;
  renderStep();
  next.focus();
});
previous.addEventListener("click", () => {
  stepIndex--;
  renderStep();
  if (previous.disabled) next.focus();
});
next.addEventListener("click", () => {
  stepIndex++;
  renderStep();
  if (next.disabled) previous.focus();
});
renderTimeline();

const search = get("source-search");
const sourceList = get("source-list");
const entries = files.map(([file, symbols, description, chapter]) => {
  const item = document.createElement("li");
  const title = document.createElement("a");
  const text = document.createElement("p");
  const chapterLink = document.createElement("a");
  title.href = "../src/" + file;
  title.textContent = "src/" + file;
  chapterLink.href = "#" + chapter;
  chapterLink.textContent = document.querySelector("#" + chapter + " h2").textContent;
  text.textContent = description;
  item.append(title);
  if (symbols) {
    const code = document.createElement("code");
    code.textContent = symbols;
    item.append(code);
  }
  item.append(text, chapterLink);
  sourceList.append(item);
  const keywords = [title.textContent, symbols, description, chapterLink.textContent].join(" ");
  return { item, keywords: keywords.normalize("NFKC").toLowerCase() };
});

function filterSources() {
  const terms = search.value.normalize("NFKC").trim().toLowerCase().split(/\s+/u);
  let count = 0;
  for (const { item, keywords } of entries) {
    item.hidden = !terms.every((term) => keywords.includes(term));
    if (!item.hidden) count++;
  }
  get("source-count").textContent = count ? `${count} / ${files.length} 件` : "一致するファイルがありません。";
}

search.addEventListener("input", filterSources);
filterSources();
