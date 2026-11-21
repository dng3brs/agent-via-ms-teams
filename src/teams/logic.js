import { randomUUID } from "node:crypto";

const uuid = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const prefix = new RegExp(
  `^\\s*【\\s*(?:(新規)|(reqid)\\s*[:：]\\s*(${uuid}))\\s*】\\s*`,
  "iu",
);
export function parseMessage(text) {
  const match = prefix.exec(text);
  if (!match) return null;
  const body = text.slice(match[0].length);
  if (!body.trim()) return null;
  return { requestId: match[1] ? null : match[3].toLowerCase(), body };
}
export function japanTime(value) {
  if (
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}(?:Z|[+-]\d\d:\d\d)$/.test(
      value ?? "",
    )
  )
    throw new Error("投稿日時をミリ秒単位で取得できません");
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) throw new Error("不正な投稿日時です");
  return new Date(date.valueOf() + 9 * 60 * 60 * 1000)
    .toISOString()
    .replace("Z", "+09:00");
}
export function collect(db, messages, limit, pending) {
  const exists = db.prepare("SELECT 1 FROM cua_messages WHERE msg_id = ?");
  const requestExists = db.prepare(
    "SELECT 1 FROM cua_messages WHERE direction = 'inbound' AND lower(request_id) = ?",
  );
  for (const m of messages) {
    if (m.direction === "outbound") continue;
    if (m.direction !== "inbound" || !m.id)
      throw new Error("メッセージの方向または ID を判別できません");
    if (exists.get(m.id)) return "duplicate";
    const parsed = parseMessage(m.text ?? "");
    if (!parsed) continue;
    if (parsed.requestId && !requestExists.get(parsed.requestId))
      throw new Error(`未登録の request_id です: ${parsed.requestId}`);
    pending.push({
      id: m.id,
      isNew: !parsed.requestId,
      requestId: parsed.requestId ?? randomUUID(),
      body: parsed.body,
      postedAt: japanTime(m.time),
      attachments: m.attachments ?? [],
    });
    if (pending.length >= limit) return "limit";
  }
  return null;
}
