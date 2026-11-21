import test from 'node:test'; import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import os from 'node:os'; import path from 'node:path';
import {delegate,callError} from '../src/cua.js';
import {Stage1Agent} from '../src/stage1.js';
test('stage 2 receives a fixed context and publishes its result',async()=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'cua-dispatch-'));
 try {
  const turn=path.join(root,'turn'),cua=path.join(turn,'cua'),folder=path.join(cua,'call_001');await mkdir(folder,{recursive:true});
  const instruction=path.join(folder,'instruction.md');await writeFile(instruction,'perform operation');
  const manifest=path.join(turn,'agent-context.json');const data={request_dir:root,turn_dir:turn,previous_turns:[],stage2:{command:['fake'],timeout_seconds:5}};
  const runner=async(args)=>{const ctx=JSON.parse(await readFile(args.at(-1),'utf8'));assert.equal(ctx.instruction,instruction);await writeFile(ctx.result,'observed');return {returncode:0,timed_out:false};};
  assert.equal(await delegate(manifest,instruction,{trustedContext:data,processRunner:runner}),path.join(folder,'result.md'));
  assert.equal(await callError(turn),null);
  await assert.rejects(delegate(manifest,instruction,{trustedContext:data,processRunner:runner}));
 } finally {await rm(root,{recursive:true,force:true});}
});
test('stage 1 publishes a manifest and collects process result',async()=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'cua-stage1-'));
 try {
  const turn=path.join(root,'turn'),input=path.join(turn,'input'),output=path.join(turn,'output'),cua=path.join(turn,'cua');
  for(const dir of [input,output,cua])await mkdir(dir,{recursive:true});
  const context={request_dir:root,turn_dir:turn,input_dir:input,output_dir:output,cua_dir:cua,common_instructions_dir:path.join(root,'common_instructions'),previous_turns:[],available_skills:[]};
  const runner=async args=>{const manifest=JSON.parse(await readFile(args.at(-1),'utf8'));assert.equal(manifest.turn_no,1);return {returncode:0,timed_out:false};};
  const agent=new Stage1Agent({command:['fake'],timeout_seconds:5},{processRunner:runner});
  const result=await agent.run({request_id:'id',turn_no:1},context);assert.equal(result.returncode,0);assert.equal(result.cua_error,null);
 } finally {await rm(root,{recursive:true,force:true});}
});
