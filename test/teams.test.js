import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { parseMessage, japanTime, collect } from '../src/teams/logic.js';
import { comparable, postPending, sendOnTeams } from '../src/teams/outbound.js';

const id = 'a1234567-1234-4567-8abc-123456789abc';
const time = '2026-11-20T12:46:06.827Z';
function db() {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE cua_messages (msg_id TEXT PRIMARY KEY, request_id TEXT, direction TEXT)');
  return db;
}
test('接頭辞の空白、大小文字、コロン、改行と空本文', () => {
  assert.deepEqual(parseMessage(' \n【  rEqId ： ' + id.toUpperCase() + ' 】\n\n本文\n二行目'), { requestId: id, body: '本文\n二行目' });
  assert.deepEqual(parseMessage('【新規】 あいう'), { requestId: null, body: 'あいう' });
  assert.equal(parseMessage('【新規】 \n'), null);
  assert.equal(parseMessage('前置き【新規】本文'), null);
  assert.equal(parseMessage('【ReqID:invalid】本文'), null);
});
test('日本時間でミリ秒を保持', () => {
  assert.equal(japanTime(time), '2026-11-20T21:46:06.827+09:00');
  assert.throws(() => japanTime('2026-11-20T12:46:06Z'));
});
test('登録済み ID は接頭辞なしでも中断し、送信は無視', () => {
  const d = db(); d.prepare('INSERT INTO cua_messages VALUES (?, ?, ?)').run('old', id, 'inbound');
  const pending = [];
  assert.equal(collect(d, [{ direction: 'outbound', id: 'own', text: '【新規】本文', time }, { direction: 'inbound', id: 'old', text: '編集後' }, { direction: 'inbound', id: 'older', text: '【新規】本文', time }], 25, pending), 'duplicate');
  assert.equal(pending.length, 0); d.close();
});
test('ReqID は登録済み inbound のみ許可し、大文字小文字を無視', () => {
  const d = db(); d.prepare('INSERT INTO cua_messages VALUES (?, ?, ?)').run('old', id.toUpperCase(), 'outbound');
  const msg = { direction: 'inbound', id: 'new', text: `【ReqID:${id}】本文`, time };
  assert.throws(() => collect(d, [msg], 25, []), /未登録/);
  d.prepare('INSERT INTO cua_messages VALUES (?, ?, ?)').run('old2', id.toUpperCase(), 'inbound');
  const pending = []; assert.equal(collect(d, [msg], 1, pending), 'limit');
  assert.equal(pending[0].requestId, id); d.close();
});
test('新規の上限および未登録 ReqID での失敗', () => {
  const d = db(); const pending = [];
  const first = { direction: 'inbound', id: '1', text: '【新規】本文', time };
  assert.equal(collect(d, [first], 1, pending), 'limit');
  assert.match(pending[0].requestId, /^[0-9a-f-]{36}$/);
  assert.throws(() => collect(d, [{ ...first, id: '2', text: `【ReqID:${pending[0].requestId}】返信` }], 25, pending), /未登録/);
  d.close();
});

function outboundDb() {
  const d = new DatabaseSync(':memory:');
  d.exec('CREATE TABLE cua_messages (id INTEGER PRIMARY KEY, msg_id TEXT UNIQUE, request_id TEXT, direction TEXT, body TEXT, posted_at TEXT, post_status TEXT, registered_at TEXT)');
  d.exec('CREATE TABLE cua_attachments (message_id INTEGER, attachment_no INTEGER, filename TEXT, content BLOB)');
  return d;
}
test('outbound を古い順に送信し、各行を投稿済みに更新する', async () => {
  const d = outboundDb();
  const insert = d.prepare('INSERT INTO cua_messages (msg_id,request_id,direction,body,posted_at,post_status,registered_at) VALUES (?, ?, ?, ?, ?, ?, ?)');
  insert.run('later', 'unregistered', 'outbound', '', '2026-01-02', 'pending', '2026-01-02');
  insert.run('earlier', id, 'outbound', '本文', '2026-01-01', 'pending', '2026-01-01');
  insert.run('inbound', id, 'inbound', '受信', '2026-01-01', null, '2026-01-01');
  const sent = [];
  assert.equal(await postPending(d, async row => { sent.push(row); return { id: `teams-${row.msg_id}`, time }; }), 2);
  assert.deepEqual(sent.map(r => r.msg_id), ['earlier', 'later']);
  assert.equal(sent[1].body, '');
  assert.deepEqual({ ...d.prepare("SELECT post_status, posted_at FROM cua_messages WHERE msg_id = 'teams-earlier'").get() }, { post_status: 'posted', posted_at: '2026-11-20T21:46:06.827+09:00' });
  d.close();
});
test('送信の失敗で停止し、先行コミットは保持し、失敗行と後続行は pending', async () => {
  const d = outboundDb();
  const insert = d.prepare('INSERT INTO cua_messages (msg_id,request_id,direction,body,posted_at,post_status,registered_at) VALUES (?, ?, ?, ?, ?, ?, ?)');
  for (const [id, date] of [['a', '1'], ['b', '2'], ['c', '3']]) insert.run(id, 'req', 'outbound', 'body', date, 'pending', date);
  const calls = [];
  await assert.rejects(postPending(d, async row => { calls.push(row.msg_id); if (row.msg_id === 'b') throw new Error('失敗'); return { id: 'teams-a', time }; }), /失敗/);
  assert.deepEqual(calls, ['a', 'b']);
  assert.equal(d.prepare("SELECT post_status FROM cua_messages WHERE msg_id = 'teams-a'").get().post_status, 'posted');
  assert.equal(d.prepare("SELECT count(*) AS n FROM cua_messages WHERE post_status = 'pending'").get().n, 2);
  d.close();
});
test('送信待ちの添付を順に読み、送信失敗時は pending を維持する', async () => {
  const d = outboundDb();
  const result = d.prepare("INSERT INTO cua_messages (request_id,direction,body,post_status,registered_at) VALUES (?, 'outbound', ?, 'pending', ?)").run(id, 'body', '1');
  d.prepare('INSERT INTO cua_attachments VALUES (?, ?, ?, ?)').run(result.lastInsertRowid, 1, 'a.txt', Buffer.from('data'));
  await assert.rejects(postPending(d, async row => {
    assert.equal(row.attachments[0].filename, 'a.txt');
    assert.equal(row.attachments[0].content.toString(), 'data');
    throw new Error('upload failed');
  }), /upload failed/);
  assert.equal(d.prepare('SELECT post_status FROM cua_messages').get().post_status, 'pending');
  d.close();
});
test('画面比較では改行と末尾空白を正規化する', () => {
  assert.equal(comparable('header\r\n本文\u00a0\n'), 'header\n本文');
  assert.notEqual(comparable('header\n本文'), comparable('header\n別の本文'));
});

test('送信前後にボタンの識別子が変わっても送信でき、既存の一致する下書きも使える', async () => {
  const text = `【ReqID:${id}】\n本文`;
  for (const initial of ['', text]) {
    let draft = initial, clicked = false;
    const editor = { count: async () => 1, evaluate: async fn => fn.toString().includes('content-card-renderer') ? false : draft, click: async () => {} };
    const button = { count: async () => 1, getAttribute: async () => 'chat-id', click: async () => { clicked = true; } };
    const viewport = { evaluate: async fn => fn.toString().includes('scrollTop') ? undefined : [] };
    const page = {
      locator: selector => selector.includes('message-pane-list-viewport') ? viewport : selector.includes('ckeditor') ? editor : (assert.match(selector, /sendMessageCommands-send.*newMessageCommands-send/), button),
      keyboard: { press: async () => { draft += '\n'; }, insertText: async value => { draft += value; } },
      waitForFunction: async (fn, arg) => arg ? { jsonValue: async () => ({ id: 'teams-id', time }) } : undefined,
    };
    assert.deepEqual(await sendOnTeams(page, { chatId: 'chat-id' }, { request_id: id, body: '本文' }), { id: 'teams-id', time });
    assert.equal(draft, text);
    assert.equal(clicked, true);
  }
});
