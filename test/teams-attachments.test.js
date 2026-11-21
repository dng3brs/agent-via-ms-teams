import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { downloadAttachments, uploadAttachments, uploadFiles } from '../src/teams/attachments.js';

test('upload payload preserves bytes and rejects duplicate basenames', () => {
  const files = uploadFiles([{ filename: 'folder/a.txt', content: Buffer.from('hello') }]);
  assert.equal(files[0].name, 'a.txt');
  assert.equal(files[0].buffer.toString(), 'hello');
  assert.throws(() => uploadFiles([{filename:'one/a.txt',content:Buffer.alloc(0)}, {filename:'two/A.txt',content:Buffer.alloc(0)}]), /重複/);
});

test('upload selects files and waits for Teams to confirm attachment previews', async () => {
  let selected, waited = false;
  const page = {
    locator: () => ({ count: async () => 1, click: async () => {} }),
    getByRole: () => ({ waitFor: async () => {}, click: async () => {} }),
    waitForEvent: async () => ({ setFiles: async files => { selected = files; } }),
    waitForFunction: async (_fn, names) => { assert.deepEqual(names, ['a.txt']); waited = true; },
  };
  assert.deepEqual(await uploadAttachments(page, [{ filename:'a.txt', content:Buffer.from('abc') }]), ['a.txt']);
  assert.equal(selected[0].buffer.toString(), 'abc');
  assert.equal(waited, true);
});

test('download stores the exact file bytes from the matching message', async () => {
  const card = { hover: async () => {}, locator: selector => ({ count: async () => selector.includes('縮小版') ? 0 : 1, click: async () => {} }) };
  const grid = { locator: selector => selector.includes('role="group"') ? { count: async () => 1, nth: () => card } : { count: async () => 0 } };
  const wrapper = { locator: selector => selector.includes('AMSImage') ? { count: async () => 0 } : selector.includes('chat-pane-message')
    ? { count: async () => 1, getAttribute: async () => 'message-1' }
    : { count: async () => 1, nth: () => grid } };
  const page = { locator: () => ({ all: async () => [wrapper] }), waitForEvent: async () => ({ suggestedFilename: () => 'a.txt', createReadStream: async () => Readable.from([Buffer.from('abc')]) }) };
  const files = await downloadAttachments(page, 'message-1');
  assert.equal(files[0].filename, 'a.txt');
  assert.equal(files[0].content.toString(), 'abc');
  await assert.rejects(downloadAttachments(page, 'missing'), /消えました/);
});

test('inline image bytes are stored with a usable fallback name', async () => {
  const wrapper = { locator: selector => {
    if (selector.includes('AMSImage')) return {count: async () => 1, nth: () => ({evaluate: async () => ({data: Buffer.from('image').toString('base64'), name: '', type: 'image/png', index: 0})})};
    if (selector.includes('chat-pane-message')) return {count: async () => 1, getAttribute: async () => 'image-message'};
    return {count: async () => 0};
  }};
  const page = {locator: () => ({all: async () => [wrapper]})};
  const files = await downloadAttachments(page, 'image-message');
  assert.equal(files[0].filename, 'image-1.png');
  assert.equal(files[0].content.toString(), 'image');
});

test('each file in a multi-attachment grid is downloaded separately', async () => {
  let clicks = 0;
  const card = {hover: async () => {}, locator: selector => ({count: async () => selector.includes('縮小版') ? 0 : 1, click: async () => { clicks++; }})};
  const grid = {locator: selector => selector.includes('role="group"') ? {count: async () => 2, nth: () => card} : {count: async () => 0}};
  const wrapper = {locator: selector => selector.includes('AMSImage') ? {count: async () => 0} : selector.includes('chat-pane-message') ? {count: async () => 1, getAttribute: async () => 'm'} : {count: async () => 1, nth: () => grid}};
  let n = 0;
  const page = {locator: () => ({all: async () => [wrapper]}), waitForEvent: async () => {const name = `${++n}.txt`; return {suggestedFilename: () => name, createReadStream: async () => Readable.from([Buffer.from(name)])};}};
  const files = await downloadAttachments(page, 'm');
  assert.deepEqual(files.map(file => file.filename), ['1.txt', '2.txt']);
  assert.equal(clicks, 2);
});
