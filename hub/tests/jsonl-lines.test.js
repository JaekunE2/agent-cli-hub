'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const lines = require('../jsonl-lines');
const {SearchIndex} = require('../searchindex');
const {readAppend} = require('../codex-token-storage');

test('lines split across byte boundaries are joined once and only after newline', t => {
  const original = Buffer.concat;
  const copy = t.mock.method(Buffer, 'concat', original);
  const seen = [];
  const feed = lines(buf => seen.push(buf.toString()));
  for (const byte of Buffer.from('한글🙂')) feed(Buffer.of(byte));
  feed(Buffer.from('\n\nnext\r\npartial'));
  assert.deepEqual(seen, ['한글🙂', '', 'next\r']);
  assert.equal(copy.mock.callCount(), 1);
});

test('search and usage retain byte offsets for incomplete and oversized records', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jsonl-test-'));
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}));
  const file = path.join(dir,'rollout-2026-12-20T08-20-37-00000000-0000-0000-0000-000000000000.jsonl');
  const first = JSON.stringify({type:'response_item',payload:{type:'function_call_output',output:'가'.repeat(100000)}})+'\n';
  const next = JSON.stringify({type:'event_msg',payload:{type:'task_complete',turn_id:'한글'}});
  fs.writeFileSync(file, first + next);
  const index = Object.assign(Object.create(SearchIndex.prototype), {docs:new Map(), fileUpdates:new Map()});
  const events = [];
  let cursor;
  for (const [size, count] of [[Buffer.byteLength(first),0],[Buffer.byteLength(first+next+'\n'),1]]) {
    if (count) fs.appendFileSync(file,'\n');
    await index.updateFile(file);
    cursor = await readAppend(file,cursor,e=>events.push(e));
    assert.equal(cursor.offset,size);
    assert.equal([...index.docs.values()][0].offset,size);
    assert.equal(events.length,count);
  }
  assert.equal(events[0].ended,'한글');
});
