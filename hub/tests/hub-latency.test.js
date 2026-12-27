'use strict';
const test = require('node:test');
const { createTermEventStore } = require('../term-events');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { gunzipSync } = require('node:zlib');
const { saveState, readState, shardDirFor, needsCompaction } = require('../codex-token-storage');

test('terminal history tracks in-place edits and appended replies', () => {
  const events = createTermEventStore(null);
  events.record({ sessionId:'s', text:'실행 중', ts:'2026-01-02' });
  const row = { role:'assistant', text:'실행  중', ts:'2026-01-01' };
  const rows = [row];
  const texts = () => events.mergeIntoMessages(rows,'s').map(m => m.text);
  assert.deepEqual(texts(), ['실행  중']);
  row.text = '완료';
  assert.deepEqual(texts(), ['완료','실행 중']);
  row.ts = '2026-01-03';
  rows.push({ role:'user', text:'다음', ts:'2026-01-04' });
  assert.deepEqual(texts(), ['실행 중','완료','다음']);
});

test('terminal rows follow equal timestamps without duplicating recorded chat text', () => {
  const store = createTermEventStore(null);
  const row = (text, day) => ({ role:'assistant', text, ts:'2026-01-0'+day });
  for (const entry of [row('middle',2), row('same text',3), row('middle',4), row('last',5)]) {
    store.record({ ...entry, sessionId:'s' });
  }
  const chat = [row('first',1), row('same  text',2), row('third',4)];
  const merge = () => store.mergeIntoMessages(chat,'s').map(m => m.text);
  const expected = ['first','same  text','middle','third','last'];
  assert.deepEqual(merge(), expected);
  chat.reverse();
  assert.deepEqual(merge(), expected);
  assert.deepEqual(chat.map(m => m.text), ['third','same  text','first']);
});

const saveCache = require('../search-cache-save');

async function fixture(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'hub-latency-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true, maxRetries: 3 }));
  return path.join(dir, 'store');
}

test('a new turn or correction persists without rewriting historical shards', async t => {
  const file = await fixture(t);
  const row = { at: Date.UTC(2026, 11, 1), tokens:[1] };
  await saveState(file, { events:{ a:row }, windows:{}, files:{} }, { forceShard:true });
  const shard = path.join(shardDirFor(file), '2026-12.json');
  const initial = await fs.readFile(shard, 'utf8');
  const state = await readState(file);
  state.events.a = { ...row, tokens:[2] };
  state.events.b = row;
  await saveState(file, state, { changed:new Set(['a','b']) });
  const next = await readState(file);
  assert.deepEqual(next.events, state.events);
  assert.equal(needsCompaction(next), false);
  next.events.c = row;
  await saveState(file, next, { changed:new Set(['c']) });
  assert.equal(await fs.readFile(shard, 'utf8'), initial);
  assert.deepEqual((await readState(file)).events, next.events);
  await saveState(file, next);
  assert.deepEqual(JSON.parse(await fs.readFile(file, 'utf8')).events, {});
  assert.deepEqual((await readState(file)).events, next.events);
});

test('streamed search snapshots retain Unicode and never replace a newer cache', async t => {
  const file = await fixture(t);
  const docs = [{ text:'한글'.repeat(80000) }, { text:'end' }];
  const read = async () => JSON.parse(gunzipSync(await fs.readFile(file)));
  await saveCache(file, 11, [], () => true);
  assert.deepEqual((await read()).docs, []);
  await saveCache(file, 11, docs, () => true);
  await saveCache(file, 11, [], () => false);
  assert.deepEqual(await read(), {v:11, docs});
});
