'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { markAgyIdeOnly, hasAgyCliConversation } = require('../agy-session');

test('AGY recent rows share a directory read and ignore other agents, API chats and sidecars', async t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-agy-list-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const dir = path.join(home, '.gemini', 'antigravity-cli', 'conversations');
  const rows = () => ['abc-123', 'fff-456', 'aaa', '../wrong', '0f-000', 'bad-name']
    .map(sessionId => ({ sessionId, agent: 'agy' })).concat(
      { sessionId: 'aaa', agent: 'codex' }, { sessionId: 'aaa', agent: 'agy', structured: true });
  const missing = rows();
  await markAgyIdeOnly(missing, home);
  assert.equal(missing.filter(row => row.ideOnly).length, 6);
  fs.mkdirSync(dir, { recursive: true });
  for (const name of ['abc-123.db', 'fff-456.pb', 'aaa.db-wal', '0F-000.DB', 'bad-name.db']) {
    fs.writeFileSync(path.join(dir, name), '');
  }
  const list = t.mock.method(fs.promises, 'readdir');
  const probe = t.mock.method(fs, 'existsSync');
  const actual = rows();
  await markAgyIdeOnly(actual, home);
  assert.equal(list.mock.callCount(), 1);
  assert.equal(probe.mock.callCount(), 0);
  assert.deepEqual(actual.map(row => !!row.ideOnly), [false, false, true, true,
    process.platform !== 'win32', true, false, false]);
  fs.unlinkSync(path.join(dir, 'abc-123.db'));
  assert.equal(hasAgyCliConversation('abc-123', home), false);
  const refreshed = rows();
  await markAgyIdeOnly(refreshed, home);
  assert.equal(refreshed[0].ideOnly, true);
  list.mock.mockImplementation(async () => { throw Object.assign(new Error(), { code: 'EACCES' }); });
  const fallback = rows();
  await markAgyIdeOnly(fallback, home);
  assert.equal(fallback[1].ideOnly, undefined);
  assert.equal(fallback[2].ideOnly, true);
  list.mock.resetCalls();
  await markAgyIdeOnly(rows().slice(-2), home);
  assert.equal(list.mock.callCount(), 0);
});
