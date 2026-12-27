'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { workspaceEverything } = require('../workspace-everything');

test('configured Everything returns only workspace files and falls back when offline', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-workspace-es-test-'));
  const root = path.join(dir, 'project');
  const exe = path.join(dir, 'es.exe');
  const settings = path.join(dir, 'settings.json');
  const matching = path.join(root, '한글 보고서.md');
  const outside = path.join(dir, 'outside 보고서.md');
  const ignored = path.join(root, 'node_modules', 'ignored 보고서.md');
  fs.mkdirSync(path.dirname(ignored), { recursive: true });
  for (const file of [exe, matching, outside, ignored]) fs.writeFileSync(file, '');
  t.after(() => {
    for (const file of [settings, exe, matching, outside, ignored]) if (fs.existsSync(file)) fs.unlinkSync(file);
    for (const folder of [path.dirname(ignored), root, dir]) fs.rmdirSync(folder);
  });

  let offline = false;
  let searches = 0;
  const service = workspaceEverything(settings, async (file, args) => {
    assert.equal(file, fs.realpathSync(exe));
    if (args[0] === '-get-everything-version') return { stdout: '1.4.1.1032\r\n' };
    searches++;
    if (offline) throw new Error('IPC unavailable');
    assert.deepEqual(args.slice(0, 2), ['-path', root]);
    assert.deepEqual(args.slice(-2), ['-search', '보고서']);
    fs.writeFileSync(args[args.indexOf('-export-txt') + 1], '\ufeff' + [outside, matching, ignored, matching].join('\r\n'));
    return { stdout: '' };
  });
  assert.deepEqual(service.settings(), { executable: '' });
  await assert.rejects(service.save('es.exe'), /full local path/);
  assert.equal((await service.save(exe)).executable, fs.realpathSync(exe));
  const find = allowed => service.find(root, '보고서', undefined, allowed);
  assert.deepEqual(await find(true), { files: ['한글 보고서.md'], engine: 'everything' });
  assert.deepEqual(await find(false), { files: ['한글 보고서.md'], engine: 'workspace' });
  offline = true;
  assert.deepEqual(await find(true), { files: ['한글 보고서.md'], engine: 'workspace' });
  await service.save('');
  assert.deepEqual(await find(true), { files: ['한글 보고서.md'], engine: 'workspace' });
  assert.equal(searches, 2);
});
