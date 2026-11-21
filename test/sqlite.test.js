import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import os from 'node:os'; import path from 'node:path'; import {fileURLToPath} from 'node:url';
import {connect} from '../src/database.js'; import {createRequest,receive,getMessages} from '../src/queue.js';
import {registerInbound} from '../src/teams/index.js';
import {Orchestrator} from '../src/orchestrator.js'; import {Stage1Agent} from '../src/stage1.js'; import {postPending} from '../src/teams/outbound.js';
test('SQLite で受信、処理、投稿と終了済み依頼への追加を扱う',async()=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'cua-sqlite-')); const filename=path.join(root,'db.sqlite'); const db=await connect(filename);
 try {
  const id=await createRequest(db); await receive(db,id,'request',[{filename:'input.txt',content:Buffer.from('input')}]);
  const instructions=path.join(root,'instructions'); await mkdir(instructions); await writeFile(path.join(instructions,'stage1.md'),'one'); await writeFile(path.join(instructions,'stage2.md'),'two');
  const settings={storage_root:path.join(root,'requests')}; const fixture=fileURLToPath(new URL('./support/stage1.cjs',import.meta.url));
  const worker=new Orchestrator({settings,connect:()=>connect(filename),agent:new Stage1Agent({command:[process.execPath,fixture],timeout_seconds:15}),instructionSource:instructions});
  const outcome=await worker.runOnce(); assert.equal(outcome.result.state,'completed');
  const rows=await getMessages(db,id); assert.equal(rows[0].attachments[0].content.toString(),'input'); assert.equal(rows[1].body,'done');
  assert.equal(await postPending(db,async()=>({id:'teams-id',time:'2026-11-20T12:46:06.827Z'})),1);
  assert.equal(db.prepare('SELECT post_status FROM cua_messages WHERE msg_id=?').get('teams-id').post_status,'posted');
  await receive(db,id,'late'); assert.equal(await worker.runOnce(),null);
 } finally {db.close();await rm(root,{recursive:true,force:true});}
});

test('new inbound request and message commit atomically',async()=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'cua-inbound-')); const db=await connect(path.join(root,'db.sqlite'));
 try {
  const message={id:'m1',requestId:'request-1',body:'hello',postedAt:'2026-01-01',isNew:true,attachments:[{filename:'input.txt',content:Buffer.from('payload')}]};
  db.exec('BEGIN IMMEDIATE'); registerInbound(db,[message]); db.exec('COMMIT');
  assert.equal((await getMessages(db,'request-1'))[0].attachments[0].content.toString(),'payload');
  assert.equal(db.prepare('SELECT state FROM cua_requests WHERE id=?').get('request-1').state,'pending');
  db.exec('BEGIN IMMEDIATE'); assert.throws(()=>registerInbound(db,[{...message,requestId:'request-2'}])); db.exec('ROLLBACK');
  assert.equal(db.prepare('SELECT count(*) AS n FROM cua_requests WHERE id=?').get('request-2').n,0);
 } finally {db.close();await rm(root,{recursive:true,force:true});}
});
