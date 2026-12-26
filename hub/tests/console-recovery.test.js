'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fixture = require('./console-delivery-fixture');

test('a failed preflight may retry the same receipt ID, but a partial write stays unconfirmed', async t => {
  const f = fixture();
  t.after(f.close);
  const { body, request, hub } = f;
  const send = hub.helperCall;
  hub.helperCall = async () => ({ ok:false, error:'unavailable' });
  assert.equal((await request(body)).delivery, 'not-sent');
  assert.equal((await request(body,'/api/console/delivery')).code, 'DELIVERY_MISSING');
  hub.helperCall = async q => q.op==='read' ? send(q)
    : { ok:false, code:'PARTIAL_INPUT', written:2, delivery:'unconfirmed' };
  const partial = await request(body);
  assert.equal(partial.delivery, 'unconfirmed');
  assert.equal(partial.code, 'PARTIAL_INPUT');
  hub.helperCall = send;
  assert.equal((await request(body)).code, 'DELIVERY_UNKNOWN');
  assert.equal(f.actions.length, 0);
});

test('an extra Enter cannot slip between the paste and submit of the original request', async t => {
  const f = fixture();
  t.after(f.close);
  const { body, request, actions, hub } = f;
  const waiting = Promise.withResolvers();
  const release = Promise.withResolvers();
  hub.sleep = async () => { waiting.resolve(); await release.promise; };
  const first = request(body);
  await waiting.promise;
  try {
    assert.ok(hub.terminalRequestCount() > 0);
    const key = await request({pid:44,keys:['enter']});
    assert.equal(key.status,409);
    assert.equal(key.delivery,'not-sent');
    const other = await request({...body,deliveryId:'other-id-1234567890'});
    assert.equal(other.delivery,'not-sent');
    assert.equal(actions.length,1);
  } finally { release.resolve(); }
  assert.equal((await first).ok,true);
  assert.equal(hub.terminalRequestCount(),0);
  assert.deepEqual(actions.map(q=>q.text||q.keys),[body.text,['enter']]);
});
