'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { localServers } = require('../local-llm-servers');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');

test('setPerf accepts "auto" effort for a registered server', t => {
  const tempRoot = fs.realpathSync(os.tmpdir());
  const baseDir = fs.mkdtempSync(path.join(tempRoot, 'hub-auto-effort-'));
  t.after(() => {
    assert.strictEqual(path.dirname(baseDir), tempRoot);
    fs.rmSync(baseDir, { recursive: true, force: true });
  });
  const hub = { baseDir, config: { llm: { url: 'http://127.0.0.1:1', model: 'dummy' } } };
  const { setPerf, perf } = localServers(hub);
  setPerf('default', { effort: 'high' });
  const result = setPerf('default', { effort: 'auto' });
  assert.strictEqual(result.effort, 'auto');
  assert.strictEqual(perf().default.effort, 'auto');
});
