'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { SearchIndex } = require('../searchindex');

test('SearchIndex.search supports since/until, codeOnly, regex, and rejects invalid regex', () => {
  const idx = new SearchIndex(undefined, undefined, []);
  const now = Date.now();
  const oldTs = now - 20 * 86400_000;
  idx.docs.set('s1', {
    id: 's1',
    agent: 'claude',
    title: 'Code session',
    cwd: 'D:/repo/app',
    mtime: now,
    msgs: [
      { role: 'user', ts: now - 1000, text: 'Please check fooBar123 error' },
      { role: 'assistant', ts: now - 500, text: 'Here is the fix:\n```js\nconst fooBar123 = 42;\n```' },
    ],
  });
  idx.docs.set('s2', {
    id: 's2',
    agent: 'codex',
    title: 'Old session',
    cwd: 'D:/repo/old',
    mtime: oldTs,
    msgs: [
      { role: 'assistant', ts: oldTs, text: 'No code block here fooBar123' },
    ],
  });

  // codeOnly filters out s2 and user message in s1
  const codeHits = idx.search('fooBar123', { codeOnly: true });
  assert.equal(codeHits.length, 1);
  assert.equal(codeHits[0].sessionId, 's1');
  assert.equal(codeHits[0].total, 1);

  // since filters out old session
  const recentHits = idx.search('fooBar123', { since: now - 7 * 86400_000 });
  assert.equal(recentHits.length, 1);
  assert.equal(recentHits[0].sessionId, 's1');

  // regex matches and centers snippet
  const rxHits = idx.search('foo[A-Z][a-z]+\\d{3}', { regex: true });
  assert.equal(rxHits.length, 2);
  assert.ok(rxHits[0].hits[0].snippet.includes('fooBar123'));

  // invalid regex throws INVALID_REGEX
  assert.throws(
    () => idx.search('[unclosed', { regex: true }),
    (err) => err && err.code === 'INVALID_REGEX',
  );
});
