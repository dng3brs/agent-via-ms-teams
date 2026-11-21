import path from "node:path";
import { open, readFile, unlink } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { loadSettings } from "./config.js";
import { connect } from "./database.js";
import { Stage1Agent } from "./stage1.js";
import { Orchestrator } from "./orchestrator.js";
import { config as teamsConfig, launch } from "./teams/common.js";
import { selectChat, teamsCycle } from "./teams/index.js";
const lockPath = path.resolve("running.lock");
async function main() {
  const token = randomUUID();
  const lock = await open(lockPath, "wx");
  let context, db;
  try {
    await lock.writeFile(token);
    await lock.close();
    const active = async () => {
      try {
        return (await readFile(lockPath, "utf8")) === token;
      } catch (e) {
        if (e.code === "ENOENT") return false;
        throw e;
      }
    };
    const settings = await loadSettings("config.local.toml");
    const cfg = await teamsConfig();
    db = await connect(settings.database_dsn);
    context = await launch();
    const page = context.pages()[0] ?? (await context.newPage());
    await selectChat(page, cfg);
    const worker = new Orchestrator({
      settings,
      connect: () => connect(settings.database_dsn),
      agent: new Stage1Agent(settings.stage1, { stage2: settings.stage2 }),
      instructionSource: path.resolve("common_instructions"),
      skillSource: path.resolve("skills"),
    });
    while (await active()) {
      await teamsCycle(db, page, cfg);
      if (!(await active())) break;
      const outcome = await worker.runOnce();
      if (outcome)
        console.log(
          `${outcome.turn.request_id} turn=${outcome.turn.turn_no} ${outcome.result.state}`,
        );
      if (!(await active())) break;
      const until = Date.now() + settings.poll_interval_seconds * 1000;
      while (Date.now() < until && (await active()))
        await new Promise((resolve) =>
          setTimeout(resolve, Math.min(500, Math.max(0, until - Date.now()))),
        );
    }
  } finally {
    await lock.close().catch(() => {});
    try {
      if (context) await context.close();
    } finally {
      try {
        if (db) db.close();
      } finally {
        try {
          if ((await readFile(lockPath, "utf8")) === token)
            await unlink(lockPath);
        } catch (e) {
          if (e.code !== "ENOENT") throw e;
        }
      }
    }
  }
}
main().catch((error) => {
  console.error(`処理に失敗しました: ${error.message}`);
  process.exitCode = 1;
});
