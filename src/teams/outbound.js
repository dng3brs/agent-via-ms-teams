import { japanTime } from "./logic.js";
import { uploadAttachments } from "./attachments.js";

// Teams may represent spaces as non-breaking spaces and omit trailing empty lines.
export function comparable(text) {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/\u00a0/g, " ")
    .replace(/^[ \t]+$/gm, "")
    .replace(/\s+$/u, "");
}

export async function postPending(db, send) {
  const next = db.prepare(
    "SELECT id, msg_id, request_id, body FROM cua_messages WHERE direction = 'outbound' AND post_status = 'pending' ORDER BY registered_at ASC, id ASC LIMIT 1",
  );
  const update = db.prepare(
    "UPDATE cua_messages SET msg_id = ?, posted_at = ?, post_status = 'posted' WHERE id = ? AND direction = 'outbound' AND post_status = 'pending'",
  );
  const attachments = db.prepare(
    "SELECT filename, content FROM cua_attachments WHERE message_id = ? ORDER BY attachment_no",
  );
  let count = 0;
  for (;;) {
    const row = next.get();
    if (!row) return count;
    row.attachments = attachments
      .all(row.id)
      .map((file) => ({ ...file, content: Buffer.from(file.content) }));
    const result = await send(row);
    if (!result?.id || typeof result.id !== "string")
      throw new Error("投稿後のメッセージ ID を取得できません");
    const timestamp = japanTime(result.time);
    db.exec("BEGIN IMMEDIATE");
    try {
      if (update.run(result.id, timestamp, row.id).changes !== 1)
        throw new Error("投稿済みレコードを更新できません");
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
    count++;
  }
}

export async function sendOnTeams(page, cfg, row) {
  const viewport = page.locator('[data-tid="message-pane-list-viewport"]');
  await viewport.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  await page.waitForFunction(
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
  );
  const oldIds = await viewport.evaluate((el) =>
    [
      ...el.querySelectorAll(
        '[data-testid="message-wrapper"] .fui-ChatMyMessage [data-tid="chat-pane-message"][data-mid]',
      ),
    ].map((e) => e.getAttribute("data-mid")),
  );
  const editor = page.locator('[data-tid="ckeditor"][contenteditable="true"]');
  const button = page.locator(
    '[data-tid="sendMessageCommands-send"], [data-tid="newMessageCommands-send"]',
  );
  if (
    (await editor.count()) !== 1 ||
    (await button.count()) !== 1 ||
    (await button.getAttribute("data-track-thread-id")) !== cfg.chatId
  )
    throw new Error("対象チャットの投稿欄を確認できません");
  const editorText = () =>
    editor.evaluate((el) => {
      const children = [...el.children];
      return children.length && children.every((e) => e.tagName === "P")
        ? children
            .map((e) =>
              e.querySelector("[data-cke-filler]") && !e.textContent
                ? ""
                : e.innerText,
            )
            .join("\n")
        : el.innerText;
    });
  const text = `【ReqID:${row.request_id}】\n${row.body}`;
  const draft = comparable(await editorText());
  if (draft && draft !== comparable(text))
    throw new Error("投稿欄に異なる下書きがあります");
  if (!draft) {
    await editor.click();
    const lines = text.replace(/\r\n?/g, "\n").split("\n");
    for (let i = 0; i < lines.length; i++) {
      if (i) await page.keyboard.press("Shift+Enter");
      if (lines[i]) await page.keyboard.insertText(lines[i]);
    }
  }
  if (comparable(await editorText()) !== comparable(text))
    throw new Error("入力した投稿内容を確認できません");
  let attachmentNames = [];
  const hasDraftAttachments = await editor.evaluate((el) => {
    let compose = el;
    while (
      compose &&
      !compose.querySelector(
        '[data-tid="sendMessageCommands-send"], [data-tid="newMessageCommands-send"]',
      )
    )
      compose = compose.parentElement;
    if (!compose) throw new Error("投稿欄を確認できません");
    return !!compose.querySelector(
      '[data-tid*="attachment" i], [data-tid*="file-card" i], [data-testid="content-card-renderer"]',
    );
  });
  if (hasDraftAttachments)
    throw new Error("投稿欄に既存の添付ファイルがあります");
  if (row.attachments?.length) {
    attachmentNames = await uploadAttachments(page, row.attachments);
  }
  if (
    (await button.count()) !== 1 ||
    (await button.getAttribute("data-track-thread-id")) !== cfg.chatId
  )
    throw new Error("投稿直前に対象チャットの送信ボタンを確認できません");
  await button.click();
  const expected = comparable(text);
  const result = await page
    .waitForFunction(
      ({ oldIds, expected, attachmentNames }) => {
        const comparable = (text) =>
          text
            .replace(/\r\n?/g, "\n")
            .replace(/\u00a0/g, " ")
            .replace(/^[ \t]+$/gm, "")
            .replace(/\s+$/u, "");
        const matches = [
          ...document.querySelectorAll(
            '[data-tid="message-pane-list-viewport"] [data-testid="message-wrapper"] .fui-ChatMyMessage',
          ),
        ]
          .map((el) => {
            const message = el.querySelector(
              '[data-tid="chat-pane-message"][data-mid]',
            );
            const id = message?.getAttribute("data-mid");
            const content = message?.querySelector("[data-message-content]");
            const status =
              id &&
              [...el.querySelectorAll('[role="img"][aria-label]')]
                .find((e) => e.id === `read-status-icon-${id}`)
                ?.getAttribute("aria-label");
            const children = content && [...content.children];
            const text =
              children?.length && children.every((e) => e.tagName === "P")
                ? children
                    .map((e) => (e.textContent?.trim() ? e.innerText : ""))
                    .join("\n")
                : content?.innerText;
            const cardText = [
              ...el.querySelectorAll(
                '[data-tid="file-attachment-grid"] [role="group"], [data-tid*="attachment-card" i], [data-tid*="file-card" i]',
              ),
            ]
              .map(
                (card) =>
                  `${card.getAttribute("aria-label") || ""}\n${card.innerText || ""}`,
              )
              .join("\n");
            return {
              id,
              text,
              status,
              cardText,
              time: el.querySelector("time")?.getAttribute("datetime"),
            };
          })
          .filter(
            (m) =>
              m.id &&
              !oldIds.includes(m.id) &&
              m.text != null &&
              comparable(m.text) === expected &&
              attachmentNames.every((name) => m.cardText.includes(name)) &&
              m.time &&
              (m.status === "送信済み" || m.status?.includes("既読")),
          );
        return matches.length === 1
          ? { id: matches[0].id, time: matches[0].time }
          : null;
      },
      { oldIds, expected, attachmentNames },
      { timeout: 30000 },
    )
    .catch(() => {
      throw new Error("Teams 上で投稿済みメッセージを確認できません");
    });
  return result.jsonValue();
}
