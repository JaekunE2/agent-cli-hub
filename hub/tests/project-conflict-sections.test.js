'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { read, apply } = require('../project-conflict-files');
const { resolveText } = require('../project-conflict-sections');

test('conflict sections preserve other bytes, reject extra instructions, and detect edits made while awaiting a response', async t => {
  const cwd = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'hub-hunks-'));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const names = ['one.js'];
  const file = path.join(cwd, names[0]);
  const original = 'keep\r\n<<<<<<< HEAD\r\nleft\r\n||||||| base\r\nbefore\r\n=======\r\nright\r\n>>>>>>> task\r\nkeep\r\n';
  fs.writeFileSync(file, original);
  const { input, files, stamp } = await read(cwd, names);
  assert.equal(JSON.stringify(input).includes('keep'), false);
  assert.equal(input[0].base, 'before\r\n');
  const row = { id: 1, text: 'left\nright' };
  const answer = { resolutions: [row] };
  assert.throws(() => resolveText(input, files, { ...answer, path: 'extra' }));
  for (const bad of [[], [row, row], [{ ...row, id: '1' }], [{ ...row, path: '../other' }], [{ ...row, text: '<<<<<<< bad' }]]) {
    assert.throws(() => resolveText(input, files, { resolutions: bad }));
  }
  fs.appendFileSync(file, 'later');
  await assert.rejects(apply(cwd, { names, stamp }, answer), /변경/);
  assert.equal(fs.readFileSync(file, 'utf8'), original + 'later');
  fs.writeFileSync(file, original);
  await apply(cwd, { names, stamp }, answer);
  assert.equal(fs.readFileSync(file, 'utf8'), 'keep\r\nleft\r\nright\r\nkeep\r\n');
  await assert.rejects(read(cwd, ['../outside']));
  await assert.rejects(read(cwd, ['.env']));
  fs.writeFileSync(file, original.replace('left', '{"password":"dummy-value"}'));
  await assert.rejects(read(cwd, names));
  fs.writeFileSync(file, Buffer.from([0, 1]));
  await assert.rejects(read(cwd, names));
});
