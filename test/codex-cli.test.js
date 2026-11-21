import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,readdir,rm} from 'node:fs/promises';
import os from 'node:os'; import path from 'node:path';
import {runLogged,buildCommand} from '../src/codex-cli.js';
test('each stage records output, errors and lifecycle with request context',async()=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'codex-log-'));
 try {
  const context=path.join(root,'context.json');
  await writeFile(context,JSON.stringify({request_id:'req',turn_no:2,turn_dir:root,writable_dir:root}));
  for(const stage of [1,2]) {
   const command=await buildCommand('codex',stage,context,'uvx');
   assert.ok(command.includes('--json'));
   const code=await runLogged([process.execPath,'-e',`console.log(JSON.stringify({type:'event'}));console.error('diagnostic');process.exit(3)`],{stage,context,logRoot:root});
   assert.equal(code,3);
   const folder=path.join(root,`stage${stage}`,(await readdir(path.join(root,`stage${stage}`)))[0]);
   assert.equal(JSON.parse(await readFile(path.join(folder,'events.jsonl'),'utf8')).type,'event');
   assert.match(await readFile(path.join(folder,'stderr.log'),'utf8'),/diagnostic/);
   const events=(await readFile(path.join(folder,'lifecycle.jsonl'),'utf8')).trim().split('\n').map(JSON.parse);
   assert.equal(events[0].request_id,'req');assert.equal(events[0].turn_no,2);assert.equal(events[1].code,3);
  }
  assert.equal(await runLogged([path.join(root,'missing')],{stage:1,context,logRoot:root}),1);
 } finally {await rm(root,{recursive:true,force:true});}
});
