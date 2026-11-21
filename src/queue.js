import { randomUUID } from "node:crypto";
export { migrate } from "./database.js";
export async function createRequest(db) {
  const id = randomUUID();
  db.prepare("INSERT INTO cua_requests(id) VALUES (?)").run(id);
  return id;
}
export async function receive(db, requestId, body, attachments = []) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const id = db
      .prepare(
        "INSERT INTO cua_messages(request_id,direction,body) VALUES (?,'inbound',?)",
      )
      .run(requestId, body).lastInsertRowid;
    const ins = db.prepare(
      "INSERT INTO cua_attachments(message_id,attachment_no,filename,content) VALUES (?,?,?,?)",
    );
    attachments.forEach((a, i) => ins.run(id, i + 1, a.filename, a.content));
    db.exec("COMMIT");
    return id;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
export async function getMessages(db, requestId, turnNo = null) {
  const rows = db
    .prepare(
      "SELECT id,request_id,direction,turn_no,body,registered_at FROM cua_messages WHERE request_id=? AND (? IS NULL OR (turn_no=? AND direction='inbound')) ORDER BY registered_at,id",
    )
    .all(requestId, turnNo, turnNo);
  for (const row of rows)
    row.attachments = db
      .prepare(
        "SELECT filename,content FROM cua_attachments WHERE message_id=? ORDER BY attachment_no",
      )
      .all(row.id)
      .map((a) => ({ ...a, content: Buffer.from(a.content) }));
  return rows;
}
export async function startNextTurn(db) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const row = db
      .prepare(
        "SELECT r.id FROM cua_requests r JOIN cua_messages m ON m.request_id=r.id WHERE r.state IN ('pending','waiting') AND m.direction='inbound' AND m.turn_no IS NULL AND NOT EXISTS (SELECT 1 FROM cua_requests WHERE state='running') GROUP BY r.id ORDER BY min(m.registered_at),min(m.id) LIMIT 1",
      )
      .get();
    if (!row) {
      db.exec("COMMIT");
      return null;
    }
    const n = db
      .prepare(
        "SELECT coalesce(max(turn_no),0)+1 AS n FROM cua_turns WHERE request_id=?",
      )
      .get(row.id).n;
    db.prepare("INSERT INTO cua_turns(request_id,turn_no) VALUES (?,?)").run(
      row.id,
      n,
    );
    db.prepare(
      "UPDATE cua_messages SET turn_no=? WHERE request_id=? AND direction='inbound' AND turn_no IS NULL",
    ).run(n, row.id);
    db.prepare("UPDATE cua_requests SET state='running' WHERE id=?").run(
      row.id,
    );
    const messages = await getMessages(db, row.id, n);
    db.exec("COMMIT");
    return { request_id: row.id, turn_no: n, messages };
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
