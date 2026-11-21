import { readFile, readdir, lstat } from "node:fs/promises";
import path from "node:path";
import { parseStatus } from "./turns.js";

async function textFile(file) {
  const text = new TextDecoder("utf-8", { fatal: true }).decode(
    await readFile(file),
  );
  if (!text.trim()) throw new Error("Empty artifact");
  return text;
}
async function files(root, relative = "") {
  const result = [];
  for (const entry of await readdir(path.join(root, relative), {
    withFileTypes: true,
  })) {
    const name = path.join(relative, entry.name);
    const stat = await lstat(path.join(root, name));
    if (stat.isSymbolicLink()) throw new Error("Links are prohibited");
    if (stat.isDirectory()) result.push(...(await files(root, name)));
    else if (stat.isFile()) result.push(name);
    else throw new Error("Invalid artifact");
  }
  return result.sort();
}
export async function endTurn(
  root,
  process,
  { cuaError = null, completionNoticeRequired = false } = {},
) {
  const error = process.start_failed
    ? "cli_start"
    : process.timed_out
      ? "cli_timeout"
      : process.returncode !== 0
        ? "cli_exit"
        : process.cua_error || cuaError;
  if (error) return { state: "failed", send_message: false, error };
  try {
    const status = parseStatus(
      await textFile(path.join(root, "status.json")),
      completionNoticeRequired,
    );
    await textFile(path.join(root, "execution.md"));
    if (status.send_message)
      await textFile(path.join(root, "output", "message.md"));
    else if ((await files(path.join(root, "output"))).length)
      throw new Error("Unexpected output");
    return { ...status, error: null };
  } catch {
    return { state: "failed", send_message: false, error: "invalid_artifacts" };
  }
}
export async function finishTurn(client, turn, root, process, options = {}) {
  let result = await endTurn(root, process, options);
  let body = "",
    attachments = [];
  if (result.state !== "failed") {
    try {
      await files(root);
      if (result.send_message) {
        body = await textFile(path.join(root, "output", "message.md"));
        const folder = path.join(root, "output", "attachments");
        let names;
        try {
          names = await files(folder);
        } catch (error) {
          if (error.code !== "ENOENT") throw error;
          names = [];
        }
        for (const name of names) {
          if (
            name
              .split(path.sep)
              .some(
                (part) =>
                  !part ||
                  /[<>:"/\\|?*\x00-\x1f]/.test(part) ||
                  /[ .]$/.test(part) ||
                  /^(con|prn|aux|nul|conin\$|conout\$|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(
                    part,
                  ) ||
                  part.length > 240,
              )
          )
            throw new Error("Invalid attachment name");
          attachments.push({
            filename: name.split(path.sep).join("/"),
            content: await readFile(path.join(folder, name)),
          });
        }
      }
    } catch {
      result = {
        state: "failed",
        send_message: false,
        error: "invalid_artifacts",
      };
    }
  }
  client.exec("BEGIN IMMEDIATE");
  try {
    const row = client
      .prepare(
        "SELECT r.state,t.finished_at FROM cua_requests r JOIN cua_turns t ON t.request_id=r.id WHERE r.id=? AND t.turn_no=?",
      )
      .get(turn.request_id, turn.turn_no);
    if (!row || row.state !== "running" || row.finished_at !== null)
      throw new Error("Only an unfinished running turn can be finalized");
    client
      .prepare("UPDATE cua_requests SET state=? WHERE id=?")
      .run(result.state, turn.request_id);
    if (result.send_message) {
      const id = client
        .prepare(
          "INSERT INTO cua_messages(request_id,direction,turn_no,body,post_status) VALUES (?,'outbound',?,?,'pending')",
        )
        .run(turn.request_id, turn.turn_no, body).lastInsertRowid;
      const insert = client.prepare(
        "INSERT INTO cua_attachments(message_id,attachment_no,filename,content) VALUES (?,?,?,?)",
      );
      attachments.forEach((item, index) =>
        insert.run(id, index + 1, item.filename, item.content),
      );
    }
    client
      .prepare(
        "UPDATE cua_turns SET finished_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'), error_code=? WHERE request_id=? AND turn_no=?",
      )
      .run(result.error, turn.request_id, turn.turn_no);
    client.exec("COMMIT");
    return result;
  } catch (error) {
    client.exec("ROLLBACK");
    throw error;
  }
}
