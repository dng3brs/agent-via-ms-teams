import test from 'node:test';import assert from 'node:assert/strict';import {runProcess} from '../src/processes.js';
import {mkdtemp,readFile,rm} from 'node:fs/promises';import os from 'node:os';import path from 'node:path';
test('process runner returns success and enforces timeout',async()=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'cua-process-'));
 try {
  const a=await runProcess([process.execPath,'-e','process.exit(0)'],{cwd:root,timeout_seconds:10});
  assert.equal(a.start_failed,false);assert.equal(a.returncode,0);
  const b=await runProcess([process.execPath,'-e','setTimeout(()=>{},10000)'],{cwd:root,timeout_seconds:0.2});
  assert.equal(b.timed_out,true);assert.equal(b.returncode,null);
 } finally {await rm(root,{recursive:true,force:true});}
});
test('descendant cannot write after parent exits',async()=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'cua-child-'));
 try {
  const target=path.join(root,'late.txt');
  const childCode=`setTimeout(()=>require('fs').writeFileSync(${JSON.stringify(target)},'late'),1200)`;
  const parentCode=`require('child_process').spawn(process.execPath,['-e',${JSON.stringify(childCode)}],{stdio:'ignore'}).unref()`;
  const result=await runProcess([process.execPath,'-e',parentCode],{cwd:root,timeout_seconds:10});
  assert.equal(result.returncode,0);
  await new Promise(resolve=>setTimeout(resolve,1600));
  await assert.rejects(readFile(target));
 } finally {await rm(root,{recursive:true,force:true});}
});
