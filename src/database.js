import { DatabaseSync } from "node:sqlite";
import { mkdir } from "node:fs/promises";
import path from "node:path";
export async function connect(filename) {
  await mkdir(path.dirname(path.resolve(filename)), { recursive: true });
  const db = new DatabaseSync(filename);
  db.exec("PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000");
  db.end = async () => db.close();
  await migrate(db);
  return db;
}
export async function migrate(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS cua_requests (id TEXT PRIMARY KEY, state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','running','waiting','completed','unsupported','cancelled','failed')), registered_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));
CREATE TABLE IF NOT EXISTS cua_turns (request_id TEXT NOT NULL REFERENCES cua_requests(id), turn_no INTEGER NOT NULL CHECK(turn_no > 0), started_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), finished_at TEXT, error_code TEXT CHECK(error_code IN ('cli_start','cli_exit','cli_timeout','cua_exit','cua_timeout','cua_result_missing','invalid_artifacts')), PRIMARY KEY(request_id,turn_no));
CREATE TABLE IF NOT EXISTS cua_messages (id INTEGER PRIMARY KEY, request_id TEXT NOT NULL REFERENCES cua_requests(id), direction TEXT NOT NULL CHECK(direction IN ('inbound','outbound')), turn_no INTEGER, body TEXT NOT NULL, registered_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), msg_id TEXT UNIQUE, posted_at TEXT, post_status TEXT CHECK(post_status IS NULL OR post_status IN ('pending','posted')), FOREIGN KEY(request_id,turn_no) REFERENCES cua_turns(request_id,turn_no), CHECK(direction = 'inbound' OR turn_no IS NOT NULL));
CREATE INDEX IF NOT EXISTS cua_unimported_inbound ON cua_messages(registered_at,request_id) WHERE direction='inbound' AND turn_no IS NULL;
CREATE INDEX IF NOT EXISTS cua_messages_request_turn ON cua_messages(request_id,turn_no);
CREATE UNIQUE INDEX IF NOT EXISTS cua_one_outbound_per_turn ON cua_messages(request_id,turn_no) WHERE direction='outbound';
CREATE TABLE IF NOT EXISTS cua_attachments (message_id INTEGER NOT NULL REFERENCES cua_messages(id), attachment_no INTEGER NOT NULL CHECK(attachment_no > 0), filename TEXT NOT NULL, content BLOB NOT NULL, PRIMARY KEY(message_id,attachment_no));`);
}
