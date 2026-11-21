import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, writeFile, rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {endTurn} from '../src/completion.js';
test('turn artifacts and process errors', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'cua-test-'));
  try {
    await mkdir(path.join(root, 'output'));
    await writeFile(path.join(root, 'status.json'), '{"status":"completed","send_message":false}');
    await writeFile(path.join(root, 'execution.md'), 'finished');
    assert.equal((await endTurn(root,{returncode:0})).state,'completed');
    await writeFile(path.join(root,'output','extra.txt'),'unexpected');
    assert.equal((await endTurn(root,{returncode:0})).error,'invalid_artifacts');
    assert.equal((await endTurn(root,{returncode:1})).error,'cli_exit');
  } finally { await rm(root,{recursive:true,force:true}); }
});
