'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { codeMap } = require('../project-code-map');

test('focused discovery uses committed deep code and tests without sending matches or local drafts', async t => {
  const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'hub-focus-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const git = (...args) => require('node:child_process').execFileSync('git', args, { cwd: root, encoding: 'utf8' });
  git('init', '-q');
  const cwd = path.join(root, 'app');
  function write(rel, text = '// unrelated') {
    const file = path.join(cwd, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  }
  for (let i = 0; i < 80; i++) write('foo' + i + '.js');
  write('src/deep/nested/z-worker.js', 'const searchAction = "private-content-123";');
  write('tests/deep/z-worker.test.js', 'test("search");');
  write('server.js');
  write('.env.local', 'example');
  write('data/secret.json', 'search');
  git('add', 'app');
  git('-c', 'user.email=test@example.com', '-c', 'user.name=test', 'commit', '-qm', 'base');
  write('src/deep/nested/z-worker.js', '// locally replaced');
  write('src/search-draft.js', 'search');
  const map = await codeMap(cwd, '검색 기능 개선', []);
  assert.match(map, /src\/deep\/nested\/z-worker.js/);
  assert.match(map, /test tests\/deep\/z-worker.test.js/);
  assert.match(map, /entry\/shared server.js/);
  assert.doesNotMatch(map, /secret|private-content|search-draft|\.env|locally replaced|app\/src/);
});
