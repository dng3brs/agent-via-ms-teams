import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import os from 'node:os'; import path from 'node:path';
import {loadSettings} from '../src/config.js';
import {discoverSkills,fixSkill,fixedSkill} from '../src/skills.js';
test('config validates and resolves relative storage', async()=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'cua-config-'));
 try {
  const file=path.join(root,'config.toml');
  await writeFile(file,'storage_root="data"\npoll_interval_seconds=1\n[stage1]\ncommand=["node"]\ntimeout_seconds=1\n[stage2]\ncommand=["node"]\ntimeout_seconds=2\n');
  const settings=await loadSettings(file,{POC_DATABASE_DSN:'host=localhost dbname=cua user=postgres'});
  assert.equal(settings.storage_root,path.join(root,'data'));
  assert.equal(settings.database_dsn,path.join(root,'data','db.sqlite')); 
 } finally {await rm(root,{recursive:true,force:true});}
});
test('skill can be selected once and is copied',async()=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'cua-skill-'));
 try {
  const catalog=path.join(root,'catalog'), folder=path.join(catalog,'expense'), request=path.join(root,'request');
  await mkdir(folder,{recursive:true}); await mkdir(request);
  await writeFile(path.join(folder,'SKILL.md'),'---\nname: Expense\ndescription: Register\nbusinesses: [expense]\n---\nDo it.');
  const available_skills=await discoverSkills(catalog); const ctx={request_dir:request,available_skills};
  assert.equal(await fixedSkill(ctx),null);
  assert.equal((await fixSkill(ctx,'expense')).id,'expense');
  assert.equal((await fixedSkill(ctx)).name,'Expense');
  await assert.rejects(fixSkill(ctx,'expense'));
 } finally {await rm(root,{recursive:true,force:true});}
});
