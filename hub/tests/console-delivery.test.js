'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const fixture = require('./console-delivery-fixture');

test('console retries share one durable receipt, separate from PTY delivery and free of prompt text', async t => {
  const f = fixture();
  t.after(f.close);
  const { body, request, actions } = f;
  const lookup = '/api/console/delivery';
  const [a,b] = await Promise.all([request(body), request(body)]);
  assert.equal(a.ok, true);
  assert.deepEqual(b, a);
  assert.equal((await request(body, lookup, f.make())).replayed, true);
  assert.equal((await request(body)).replayed, true);
  assert.equal((await request(body, '/api/term/delivery')).code, 'DELIVERY_CONFLICT');
  assert.equal((await request({...body, expectedStartedAt:900})).code, 'DELIVERY_CONFLICT');
  assert.equal((await request({...body, deliveryId:'x'})).code, 'INVALID_DELIVERY_ID');
  assert.deepEqual(actions.map(q=>q.text||q.keys), [body.text, ['enter']]);
  assert.ok(actions.every(q=>q.expectedConsolePid===55 && q.expectedWindowId==='111'));
  const dir = path.join(f.root,'data','terminal-receipts');
  const files = fs.readdirSync(dir);
  assert.equal(files.length, 1);
  const stored = fs.readFileSync(path.join(dir,files[0]), 'utf8');
  for (const value of [body.text, body.expectedSessionId, body.deliveryId]) assert.ok(!stored.includes(value));
});

test('console checks the original session before every write, including after the helper queue', async t => {
  const f = fixture();
  t.after(f.close);
  const { body, owner, sid, request, actions, hub } = f;
  for (const row of [[sid, 201], ['other-id', 200]]) {
    owner(...row);
    const rejected = await request(body);
    assert.equal(rejected.code, 'SESSION_CHANGED');
    assert.equal(rejected.delivery, 'not-sent');
  }
  owner();
  const send = hub.helperCall;
  hub.helperCall = (q,check) => {
    if (q.op==='send') owner('changed-in-queue');
    return send(q,check);
  };
  assert.equal((await request(body)).delivery,'not-sent');
  assert.equal(actions.length,0);
  hub.helperCall = send;
  owner();
  hub.sleep = async () => owner('changed-after-paste');
  const moved = await request(body);
  assert.equal(moved.code, 'SESSION_CHANGED');
  assert.equal(moved.delivery, 'unconfirmed');
  owner();
  assert.equal((await request(body)).code, 'DELIVERY_UNKNOWN');
  assert.deepEqual(actions.map(q=>q.text), [body.text]);
});
