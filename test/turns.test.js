import test from 'node:test';
import assert from 'node:assert/strict';
import {transition, isCandidate, parseStatus} from '../src/turns.js';
test('transition requires inbound input and respects terminal states', () => {
  assert.equal(transition('pending', 'running', true), 'running');
  assert.equal(transition('running', 'completed'), 'completed');
  assert.throws(() => transition('pending', 'running'));
  assert.throws(() => transition('completed', 'running', true));
  assert.equal(isCandidate('waiting', true), true);
  assert.equal(isCandidate('waiting', false), false);
});

test('status contract rejects duplicate keys and missing notifications', () => {
  assert.deepEqual(parseStatus('{"status":"completed","send_message":false}'), {state:'completed',send_message:false});
  assert.deepEqual(parseStatus('{"send_message":true,"status":"waiting"}'), {state:'waiting',send_message:true});
  for (const input of ['{"status":"completed","status":"waiting","send_message":true}', '{"status":"waiting","send_message":false}', '{"status":"completed","send_message":1}']) assert.throws(() => parseStatus(input));
  assert.throws(() => parseStatus('{"status":"completed","send_message":false}', true));
});

