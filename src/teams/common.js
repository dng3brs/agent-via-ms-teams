import { mkdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

export const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
export const dataDir = path.join(root, "data");
export const profile = path.join(dataDir, "msedge_profile");
export const dbPath = path.join(dataDir, "db.sqlite");
export async function config() {
  const c = JSON.parse(
    (
      await readFile(path.join(root, "ms-teams-messaging-config.json"), "utf8")
    ).replace(/^\uFEFF/, ""),
  );
  if (
    typeof c.chatName !== "string" ||
    !c.chatName.trim() ||
    typeof c.chatId !== "string" ||
    !c.chatId.trim()
  )
    throw new Error("設定に chatName と chatId が必要です");
  return c;
}
export { connect as openDb } from "../database.js";
export async function launch() {
  const { chromium } = await import("playwright");
  await mkdir(dataDir, { recursive: true });
  return chromium.launchPersistentContext(profile, {
    channel: "msedge",
    headless: false,
    viewport: { width: 1440, height: 900 },
  });
}
