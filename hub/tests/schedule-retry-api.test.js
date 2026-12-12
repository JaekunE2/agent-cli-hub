'use strict';
const { test } = require('node:test');
const { randomUUID } = require('node:crypto');
const { Readable } = require('node:stream');
const assert = require('node:assert/strict');
const { fixture } = require('./schedule-link-fixture.cjs');
const { createScheduleRoutes } = require('../routes-schedules');

test('retry API validates identity, limits metadata to local history and deduplicates', async t => {
  const f = fixture(t);
  const a=await f.add('a'), b=await f.add('b',a);
  const {run}=await f.run(a);
  await f.finish(run);
  const failed=f.runs()[0];
  await f.finish(failed,'APP_FAILED');
  const route = createScheduleRoutes(()=>f.engine,{},assert.fail);
  async function call(body, local = true) {
    const req = Readable.from(body?[Buffer.from(JSON.stringify(body))]:[]);
    req.method=body?'POST':'GET';
    req.headers={host:local?'localhost:7777':'remote:7777','content-type':'application/json'};
    req.socket={remoteAddress:'127.0.0.1',localPort:7777};
    const url = new URL('http://localhost/api/schedules/'+b.id+(body?'/run':'/runs'));
    let out;
    await route(url.pathname,url,req,{},(_,code,result)=>{out={...result,code};},()=>true);
    return out;
  }
  const [row]=(await call()).items;
  assert.equal(row.retryable,true);
  assert.equal(row.parentRunId,run.id);
  const [redacted]=(await call(null,false)).items;
  assert.equal(redacted.parentRunId,undefined);
  assert.equal(redacted.retryable,undefined);
  const body={requestId:randomUUID(),retryRunId:failed.id,revision:b.revision};
  assert.equal((await call({...body,retryRunId:'not-an-id'})).code,400);
  assert.equal((await call(body,false)).code,403);
  assert.equal((await call(body)).code,201);
  assert.equal((await call(body)).run.retryOf,failed.id);
  assert.equal((await call({...body,requestId:randomUUID()})).code,409);
  assert.deepEqual(f.starts,['a','b','b']);
});
