'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { terminalReceipts } = require('../terminal-receipts');
const { randomUUID } = require('node:crypto');

function fixture(t) {
  const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'hub-receipt-'));
  t.after(() => fs.rmSync(root, { recursive: true }));
  const input = { id: 10, deliveryId: randomUUID(), text: 'confidential test message', expectedStartedAt: 11 };
  return { root, input, receive: terminalReceipts(root) };
}

test('concurrent sends and reconnect after restart share one receipt without storing message text', async t => {
  const { root, input, receive } = fixture(t);
  let submissions = 0;
  const deliver = async () => {
    submissions++;
    return [200, { ok: true, queued: true, queueId: 'queue', submittedText: input.text }];
  };
  const result = await Promise.all([receive(input, deliver), receive(input, deliver)]);
  assert.deepEqual(result[0], result[1]);
  const again = terminalReceipts(root);
  const [, saved] = await again(input, deliver);
  assert.equal(saved.replayed, true);
  assert.equal(saved.queueId, 'queue');
  assert.equal((await again({ ...input, expectedStartedAt: 22 }, deliver))[1].code, 'DELIVERY_CONFLICT');
  assert.equal(submissions, 1);
  const dir = path.join(root, 'data', 'terminal-receipts');
  assert.ok(!fs.readFileSync(path.join(dir, fs.readdirSync(dir)[0]), 'utf8').includes(input.text));
});

test('read-only reconciliation never reserves an ID or starts another delivery',async t=>{
  const {root,input,receive}=fixture(t);
  assert.equal((await receive(input))[1].code,'DELIVERY_MISSING');
  assert.equal(fs.existsSync(path.join(root,'data')),false);
  let started=0;
  const writing=receive(input,async()=>{
    started++;
    return [200,{ok:true,queued:true,queueId:'q1'}];
  });
  const check=receive(input);
  assert.deepEqual(await check,await writing);
  const restart=terminalReceipts(root);
  assert.equal((await restart(input))[1].queueId,'q1');
  assert.equal((await restart({...input,text:'different'}))[1].code,'DELIVERY_CONFLICT');
  assert.equal(started,1);
});

test('restart during a write never repeats it, known non-delivery permits retry', async t => {
  const { root, input, receive } = fixture(t);
  await receive(input, () => [409, { delivery: 'not-sent' }]);
  await assert.rejects(receive(input, () => { throw Error('interrupted'); }), /interrupted/);
  assert.equal((await terminalReceipts(root)(input, assert.fail))[1].code, 'DELIVERY_UNKNOWN');
  assert.equal((await receive({ deliveryId: '../invalid' }, assert.fail))[1].code, 'INVALID_DELIVERY_ID');
});
