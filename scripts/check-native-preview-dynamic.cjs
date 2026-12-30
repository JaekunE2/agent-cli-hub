'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const a = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const start = require('./native-server-fixture.cjs');

function git(cwd, args) {
  return execFileSync('git', args, { cwd, windowsHide: true, encoding: 'utf8' }).trim();
}

async function main() {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'native-preview-dyn-'));
  const key = randomUUID();
  const project = randomUUID();
  const wtParent = path.join(cwd, '.hub-worktrees');
  const wtDir = path.join(wtParent, 'task-dyn');
  let host;
  let active;
  try {
    fs.writeFileSync(path.join(cwd, 'README.md'), 'init\n');
    git(cwd, ['init']);
    git(cwd, ['config', 'user.email', 'test@example.com']);
    git(cwd, ['config', 'user.name', 'Test']);
    git(cwd, ['add', '.']);
    git(cwd, ['commit', '-m', 'init']);
    fs.mkdirSync(wtParent, { recursive: true });
    git(cwd, ['worktree', 'add', '-b', 'hub-task/dyn', wtDir, 'HEAD']);

    const appCode = `export default (req, res) => { res.writeHead(200, {'content-type':'text/html; charset=utf-8'}); res.end('<!doctype html><meta charset="utf-8"><h1 id="msg">동적 미리보기 OK</h1>'); };\n`;
    fs.writeFileSync(path.join(wtDir, 'app.mjs'), appCode);
    fs.writeFileSync(path.join(cwd, 'app.mjs'), appCode);

    fs.mkdirSync(path.join(cwd, 'data'));
    fs.writeFileSync(path.join(cwd, '.token'), key);
    fs.writeFileSync(
      path.join(cwd, 'data', 'projects.json'),
      JSON.stringify([
        {
          id: project,
          cwd,
          tasks: [
            { id: 'dyn', worktreePath: wtDir },
            { id: 'plain' },
          ],
        },
      ]),
    );

    host = await start(cwd, key, null, null, true, true);
    async function post(op, b = {}, expected = 200) {
      const r = await host.api('preview', {
        method: 'POST',
        headers: { 'x-token': key, 'content-type': 'application/json' },
        body: JSON.stringify({ op, ...b }),
      });
      const v = await r.json();
      if (Array.isArray(expected)) {
        a(expected.includes(r.status), `${op} status ${r.status} not in ${expected}: ${v.error || ''}`);
      } else {
        a.equal(r.status, expected, `${op} ${v.error || ''}`);
      }
      return v;
    }

    const setup = await post('setup', { project, task: 'dyn', suggest: true });
    a.equal(setup.ready, true);
    a.equal(setup.dynamic, true);

    await post('open', { project, task: 'plain', dynamic: true, entry: 'app.mjs' }, [400, 409]);

    const opened = await post('open', { project, task: 'dyn', dynamic: true, entry: 'app.mjs' });
    active = { id: opened.id, lease: opened.lease };
    a.equal(opened.dynamic, true);
    a(Number.isInteger(opened.port) && opened.port > 1024, `unexpected port: ${opened.port}`);
    a(typeof opened.image === 'string' && opened.image.length > 100, 'missing preview image');

    const checked = await post('check', { ...active, value: '동적 미리보기 OK' });
    a(Array.isArray(checked.results) && checked.results.length >= 1, 'missing check results');
    a.equal(checked.results[0].passed, true, `check failed: ${JSON.stringify(checked.results[0])}`);

    await post('close', active);
    active = null;
    console.log('PASS dynamic node preview open, check, close, non-worktree rejected');
  } finally {
    try {
      if (active) {
        await host.api('preview', {
          method: 'POST',
          headers: { 'x-token': key, 'content-type': 'application/json' },
          body: JSON.stringify({ op: 'close', ...active }),
        });
      }
    } finally {
      if (host) await host.stop(true);
      try { git(cwd, ['worktree', 'remove', '--force', wtDir]); } catch {}
      fs.rmSync(cwd, { recursive: true, force: true, maxRetries: 3 });
    }
  }
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
