import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {prepareTurn,safeFilename} from '../src/context.js';
test('context snapshots instructions and preserves attachments', async () => {
 const root=await mkdtemp(path.join(os.tmpdir(),'cua-context-'));
 try {
  const source=path.join(root,'instructions'); await mkdir(source);
  await writeFile(path.join(source,'stage1.md'),'first'); await writeFile(path.join(source,'stage2.md'),'second');
  const id='fda99be9-8548-4db9-9565-aa94c2604c12';
  const turn={request_id:id,turn_no:1,messages:[{id:'1',request_id:id,turn_no:1,direction:'inbound',body:'依頼',attachments:[{filename:'receipt.txt',content:Buffer.from('data')}]}]};
  const ctx=await prepareTurn(path.join(root,'requests'),turn,source);
  assert.equal(await readFile(path.join(ctx.input_dir,'1','attachments','001_receipt.txt'),'utf8'),'data');
  assert.equal(await readFile(path.join(ctx.common_instructions_dir,'stage1.md'),'utf8'),'first');
  await assert.rejects(prepareTurn(path.join(root,'requests'),turn,source));
  for (const bad of ['CON','x:stream','../x','test.']) assert.throws(()=>safeFilename(bad));
 } finally {await rm(root,{recursive:true,force:true});}
});
