'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const test = require('node:test');
const { scopedEvidence } = require('../project-api-evidence');

test('file-only tool-free API gets exactly the assigned text and refuses unsafe or incomplete copies', async t => {
  const cwd = fs.realpathSync(fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'hub-api-evidence-')));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const put = data => fs.writeFileSync(path.join(cwd, 'one.js'), data);
  put('const name = "예시";');
  fs.writeFileSync(path.join(cwd, 'other.js'), 'unrelated');
  const batch = [{ file: 'one.js' }, { file: 'one.js' }];
  const prompt = await scopedEvidence(cwd, batch);
  assert.deepEqual(JSON.parse(prompt.split('\n')[1]), [{ name: 'one.js', text: 'const name = "예시";' }]);
  for (const file of ['.env', 'credentials.json', '../outside', 'auth.json', 'a.pem', '.npmrc']) {
    await assert.rejects(scopedEvidence(cwd, [{ file }]));
  }
  for (const value of ['x'.repeat(80001), 'password="dummy-text"', '{"api_key":"dummy-value"}',
    '-----BEGIN OPENSSH PRIVATE KEY-----', Buffer.from([0]), Buffer.from([255])]) {
    put(value);
    await assert.rejects(scopedEvidence(cwd, batch));
  }
  put('safe');
  fs.linkSync(path.join(cwd, 'one.js'), path.join(cwd, 'two.js'));
  await assert.rejects(scopedEvidence(cwd, batch));
});
