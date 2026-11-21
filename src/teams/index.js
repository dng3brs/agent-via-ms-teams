import { config, launch, openDb } from "./common.js";
import { collect } from "./logic.js";
import { postPending, sendOnTeams } from "./outbound.js";
import { downloadAttachments } from "./attachments.js";

async function selectChat(page, cfg) {
  await page.goto("https://teams.microsoft.com/", {
    waitUntil: "domcontentloaded",
  });
  const items = page.locator(
    '[data-testid="list-item"][data-item-type="chat"]',
  );
  await page
    .waitForFunction(
      (id) =>
        [
          ...document.querySelectorAll(
            '[data-testid="list-item"][data-item-type="chat"]',
          ),
        ].some(
          (e) =>
            e.getAttribute("data-fui-tree-item-value")?.split("|").at(-1) ===
            id,
        ),
      cfg.chatId,
      { timeout: 60000 },
    )
    .catch(() => {
      throw new Error(
        "対象チャットが一覧にありません。サインインとチャット一覧を確認してください",
      );
    });
  const matches = [];
  for (const item of await items.all()) {
    const info = await item.evaluate((el) => ({
      value: el.getAttribute("data-fui-tree-item-value"),
      labels: el.getAttribute("aria-labelledby"),
    }));
    const id = info.value?.split("|").at(-1);
    if (id !== cfg.chatId) continue;
    const name = await item
      .locator('[id^="title-chat-list-item_"]')
      .first()
      .textContent();
    if (name?.trim() !== cfg.chatName)
      throw new Error("チャット ID は一致しますが名前が一致しません");
    matches.push(item);
  }
  if (matches.length !== 1)
    throw new Error(
      "指定されたチャットを一覧で一意に確認できません。サインインとチャット一覧を確認してください",
    );
  await matches[0].click();
  const heading = page.getByRole("heading", {
    name: cfg.chatName,
    exact: true,
    level: 2,
  });
  await heading.waitFor({ timeout: 15000 });
  await page.waitForFunction(
    (id) => {
      const item = [
        ...document.querySelectorAll(
          '[data-testid="list-item"][data-item-type="chat"]',
        ),
      ].find(
        (e) =>
          e.getAttribute("data-fui-tree-item-value")?.split("|").at(-1) === id,
      );
      return item
        ?.getAttribute("data-tabster")
        ?.includes("LeftRailSelectedItem");
    },
    cfg.chatId,
    { timeout: 15000 },
  );
  await page
    .locator('[data-tid="message-pane-list-viewport"]')
    .waitFor({ timeout: 15000 });
}

async function readVisible(page) {
  return page
    .locator('[data-tid="message-pane-list-viewport"]')
    .evaluate((view) => {
      return [...view.querySelectorAll('[data-testid="message-wrapper"]')]
        .map((wrapper) => {
          const received = wrapper.querySelector(".fui-ChatMessage");
          const sent = wrapper.querySelector(".fui-ChatMyMessage");
          const message = wrapper.querySelector(
            '[data-tid="chat-pane-message"][data-mid]',
          );
          const content = message?.querySelector("[data-message-content]");
          return {
            direction:
              received && !sent
                ? "inbound"
                : sent && !received
                  ? "outbound"
                  : "unknown",
            id: message?.getAttribute("data-mid"),
            time: wrapper.querySelector("time")?.getAttribute("datetime"),
            text: content?.innerText ?? "",
          };
        })
        .reverse();
    });
}

async function scan(page, db, limit) {
  const viewport = page.locator('[data-tid="message-pane-list-viewport"]');
  await viewport.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  await page
    .waitForFunction(
      () =>
        [
          ...document.querySelectorAll(
            '[data-tid="message-pane-list-viewport"] [data-tid="chat-pane-message"]',
          ),
        ].some((el) =>
          el.getAttribute("data-tabster")?.includes("message-pane-latest"),
        ),
      null,
      { timeout: 15000 },
    )
    .catch(() => {
      throw new Error("最新メッセージの表示を確認できません");
    });
  const pending = [],
    seen = new Set();
  let stationary = 0;
  for (let iteration = 0; iteration < 1000; iteration++) {
    const messages = await readVisible(page);
    const fresh = messages.filter((m) => !m.id || !seen.has(m.id));
    const start = pending.length;
    const stop = collect(db, fresh, limit, pending);
    for (const message of pending.slice(start))
      message.attachments = await downloadAttachments(page, message.id);
    for (const m of fresh) if (m.id) seen.add(m.id);
    if (stop) return { pending, reason: stop };
    const before = await viewport.evaluate((el) => ({
      top: el.scrollTop,
      height: el.scrollHeight,
      first: el
        .querySelector('[data-testid="message-wrapper"] [data-mid]')
        ?.getAttribute("data-mid"),
    }));
    await viewport.evaluate((el) => {
      el.scrollTop = Math.max(
        0,
        el.scrollTop - Math.max(100, el.clientHeight * 0.7),
      );
    });
    await page.waitForTimeout(1200);
    const after = await viewport.evaluate((el) => ({
      top: el.scrollTop,
      height: el.scrollHeight,
      first: el
        .querySelector('[data-testid="message-wrapper"] [data-mid]')
        ?.getAttribute("data-mid"),
    }));
    if (
      before.top <= 1 &&
      after.top <= 1 &&
      before.height === after.height &&
      before.first === after.first
    )
      stationary++;
    else stationary = 0;
    if (stationary >= 3) return { pending, reason: "history-end" };
  }
  throw new Error("履歴の走査上限に到達しました");
}

export async function teamsCycle(db, page, cfg) {
  const sent = await postPending(db, (row) => sendOnTeams(page, cfg, row));
  console.log(`${sent} messages posted`);
  db.exec("BEGIN IMMEDIATE");
  try {
    const count = db
      .prepare(
        "SELECT COUNT(*) AS n FROM cua_messages WHERE direction = 'inbound'",
      )
      .get().n;
    const result = await scan(page, db, count === 0 ? 1 : 25);
    registerInbound(db, result.pending);
    db.exec("COMMIT");
    console.log(
      `${result.pending.length} messages received (${result.reason})`,
    );
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
export { selectChat };

export function registerInbound(db, messages) {
  const request = db.prepare("INSERT INTO cua_requests(id) VALUES (?)");
  const insert = db.prepare(
    "INSERT INTO cua_messages (msg_id, request_id, direction, turn_no, body, posted_at) VALUES (?, ?, 'inbound', NULL, ?, ?)",
  );
  const attachment = db.prepare(
    "INSERT INTO cua_attachments (message_id, attachment_no, filename, content) VALUES (?, ?, ?, ?)",
  );
  for (const m of messages) {
    if (m.isNew) request.run(m.requestId);
    const messageId = insert.run(
      m.id,
      m.requestId,
      m.body,
      m.postedAt,
    ).lastInsertRowid;
    for (const [index, file] of (m.attachments ?? []).entries())
      attachment.run(messageId, index + 1, file.filename, file.content);
  }
}
