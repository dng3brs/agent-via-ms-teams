import path from "node:path";
import { safeFilename } from "../context.js";

const grids = '[data-tid="file-attachment-grid"]';

// Download while the message is still rendered: Teams virtualizes the history.
export async function downloadAttachments(page, messageId) {
  const wrappers = page.locator('[data-testid="message-wrapper"]');
  let wrapper;
  for (const candidate of await wrappers.all()) {
    const message = candidate.locator(
      '[data-tid="chat-pane-message"][data-mid]',
    );
    if (
      (await message.count()) === 1 &&
      (await message.getAttribute("data-mid")) === messageId
    ) {
      if (wrapper)
        throw new Error("添付のあるメッセージを一意に確認できません");
      wrapper = candidate;
    }
  }
  if (!wrapper) throw new Error("添付のあるメッセージが画面から消えました");
  const found = wrapper.locator(grids);
  const inlineImages = wrapper.locator(
    '[data-tid="chat-pane-message"] img[itemtype="http://schema.skype.com/AMSImage"]',
  );
  const attachments = [];
  for (let i = 0; i < (await inlineImages.count()); i++) {
    const result = await inlineImages.nth(i).evaluate(async (img, index) => {
      if (
        img.closest(
          '[data-tid="file-attachment-grid"], [data-tid*="attachment-card" i], [data-tid*="file-card" i]',
        )
      )
        return null;
      let url = img.currentSrc || img.src;
      if (!url) throw new Error("画像の取得先がありません");
      if (/\/views\/imgpsh/i.test(url))
        url = url.replace(/\/views\/[^/?]+/i, "/views/imgo");
      const response = await fetch(url, { credentials: "include" });
      const type = (response.headers.get("content-type") || "")
        .split(";")[0]
        .toLowerCase();
      if (!response.ok || !type.startsWith("image/"))
        throw new Error("画像の実体を取得できません");
      const bytes = new Uint8Array(await response.arrayBuffer());
      let binary = "";
      for (let offset = 0; offset < bytes.length; offset += 0x8000)
        binary += String.fromCharCode(
          ...bytes.subarray(offset, offset + 0x8000),
        );
      return {
        data: btoa(binary),
        name: img.getAttribute("alt") || "",
        type,
        index,
      };
    }, i);
    if (!result) continue;
    let filename;
    try {
      filename = safeFilename(result.name);
    } catch {
      const extension = {
        "image/jpeg": "jpg",
        "image/png": "png",
        "image/gif": "gif",
        "image/webp": "webp",
        "image/bmp": "bmp",
      }[result.type];
      if (!extension) throw new Error("添付画像のファイル名を決定できません");
      filename = `image-${result.index + 1}.${extension}`;
    }
    attachments.push({ filename, content: Buffer.from(result.data, "base64") });
  }
  if (!(await found.count()) && !attachments.length) {
    const unknown = wrapper.locator(
      '[data-tid*="attachment" i], [data-tid*="file-card" i]',
    );
    if (await unknown.count())
      throw new Error("添付ファイルの表示形式を確認できません");
  }
  for (let i = 0; i < (await found.count()); i++) {
    const grid = found.nth(i);
    const cards = grid.locator(
      '[role="group"]:has([data-testid="content-card-renderer"])',
    );
    const images = grid.locator('img[data-tid^="lazy-image"]');
    if (!(await cards.count()) && !(await images.count()))
      throw new Error("添付ファイルの表示形式を確認できません");
    for (let j = 0; j < (await cards.count()); j++) {
      const card = cards.nth(j);
      await card.hover();
      const preview = card.locator(
        'img[aria-label="縮小版プレビュー"], img[aria-label="Thumbnail preview"]',
      );
      if ((await preview.count()) === 1) {
        attachments.push(await downloadImage(page, preview));
        continue;
      }
      const direct = card.locator(
        'button[aria-label*="ダウンロード"], button[aria-label*="download" i], button[data-tid*="download" i]',
      );
      if ((await direct.count()) === 1) {
        const [download] = await Promise.all([
          page.waitForEvent("download", { timeout: 30000 }),
          direct.click(),
        ]);
        attachments.push(await readDownload(download));
        continue;
      }
      const more = card.locator(
        'button[aria-label*="その他"], button[aria-label*="more actions" i]',
      );
      if ((await more.count()) !== 1)
        throw new Error("添付ファイルの操作ボタンを確認できません");
      await more.click();
      const item = page.getByRole("menuitem", {
        name: /ダウンロード|download/i,
      });
      if ((await item.count()) !== 1)
        throw new Error("添付ファイルのダウンロードを確認できません");
      const [download] = await Promise.all([
        page.waitForEvent("download", { timeout: 30000 }),
        item.click(),
      ]);
      attachments.push(await readDownload(download));
    }
    for (let j = 0; j < (await images.count()); j++)
      attachments.push(await downloadImage(page, images.nth(j)));
  }
  return attachments;
}

async function downloadImage(page, image) {
  await image.click();
  try {
    const button = page.getByRole("button", {
      name: /^(ダウンロード|download)$/i,
    });
    await button.waitFor({ state: "visible", timeout: 15000 });
    const [download] = await Promise.all([
      page.waitForEvent("download", { timeout: 30000 }),
      button.click(),
    ]);
    return await readDownload(download);
  } finally {
    await page.keyboard.press("Escape");
  }
}

async function readDownload(download) {
  const filename = safeFilename(download.suggestedFilename());
  const stream = await download.createReadStream();
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  return { filename, content: Buffer.concat(chunks) };
}

export function uploadFiles(files) {
  const names = new Set();
  return files.map((file) => {
    const name = safeFilename(path.posix.basename(file.filename));
    if (names.has(name.toLowerCase()))
      throw new Error("送信する添付ファイル名が重複しています");
    names.add(name.toLowerCase());
    return {
      name,
      mimeType: "application/octet-stream",
      buffer: Buffer.from(file.content),
    };
  });
}

export async function uploadAttachments(page, files) {
  const payload = uploadFiles(files);
  const attach = page.locator(
    'button[data-tid="newMessageCommands-FilePicker"], button[aria-label="ファイルを添付"], button[aria-label="Attach file"]',
  );
  if ((await attach.count()) !== 1)
    throw new Error("添付ボタンを一意に確認できません");
  await attach.click();
  const item = page.getByRole("menuitem", {
    name: /このデバイスからアップロード|upload from (this )?(device|computer)/i,
  });
  await item.waitFor({ state: "visible", timeout: 15000 });
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser", { timeout: 15000 }),
    item.click(),
  ]);
  await chooser.setFiles(payload);
  await page.waitForFunction(
    (names) => {
      const editor = document.querySelector(
        '[data-tid="ckeditor"][contenteditable="true"]',
      );
      let compose = editor;
      while (
        compose &&
        !compose.querySelector(
          '[data-tid="sendMessageCommands-send"], [data-tid="newMessageCommands-send"]',
        )
      )
        compose = compose.parentElement;
      if (!compose) return false;
      const previews = [
        ...compose.querySelectorAll(
          '[role="group"]:has([data-testid="content-card-renderer"])',
        ),
      ].map((el) => el.getAttribute("aria-label"));
      const send = compose.querySelector(
        '[data-tid="sendMessageCommands-send"], [data-tid="newMessageCommands-send"]',
      );
      return (
        previews.length === names.length &&
        names.every((name) => previews.includes(name)) &&
        !compose.querySelector('[role="progressbar"], [aria-busy="true"]') &&
        !send.disabled &&
        send.getAttribute("aria-disabled") !== "true"
      );
    },
    payload.map((file) => file.name),
    { timeout: 60000 },
  );
  return payload.map((file) => file.name);
}
