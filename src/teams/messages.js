import { openDb } from "./common.js";
import { loadSettings } from "../config.js";
try {
  const db = await openDb(
    (await loadSettings("config.local.toml")).database_dsn,
  );
  const rows = db
    .prepare(
      "SELECT msg_id, request_id, direction, turn_no, body, posted_at, post_status FROM cua_messages ORDER BY registered_at DESC, id DESC",
    )
    .all();
  console.log(JSON.stringify(rows, null, 2));
  db.close();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
