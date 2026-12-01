'use strict';
// nas_archive.py: idle units move oldest-first, the NAS copy is verified before the local file goes,
// small files / kept extensions / recently changed folders stay, and restore brings the files back.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const SCRIPT = path.join(__dirname, '..', 'plugins', 'hub-cleanup', 'nas_archive.py');
const PY = process.env.HUB_TEST_PYTHON || 'python';
const hasPython = spawnSync(PY, ['--version']).status === 0;

function py(args) {
  const r = spawnSync(PY, ['-X', 'utf8', SCRIPT, ...args], { encoding: 'utf8', env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
  assert.strictEqual(r.status, 0, r.stderr);
  return JSON.parse(r.stdout.trim().split('\n').pop());
}
function put(file, bytes, daysOld) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, Buffer.alloc(bytes, 7));
  const t = Date.now() / 1000 - daysOld * 86400;
  fs.utimesSync(file, t, t);
}

test('nas archive: plan, run with verification, keep rules, restore', { skip: !hasPython && 'python not found' }, () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nasarch-'));
  const root = path.join(tmp, 'work'), dest = path.join(tmp, 'nas'), stateDir = path.join(tmp, 'state');
  fs.mkdirSync(dest);
  const MB = 1 << 20;
  put(path.join(root, 'old_exp', 'ckpt', 'model.pt'), 2 * MB, 200);
  put(path.join(root, 'old_exp', 'train.py'), 2 * MB, 200);          // code: stays
  put(path.join(root, 'old_exp', 'tiny.bin'), 1000, 200);             // small: stays
  put(path.join(root, 'older_exp', 'data.npz'), 3 * MB, 400);
  put(path.join(root, 'live_exp', 'data.npz'), 3 * MB, 200);
  put(path.join(root, 'live_exp', 'new.log.bin'), 2 * MB, 1);         // changed yesterday → whole unit stays
  const drive = tmp[0].toUpperCase();
  const cfg = path.join(tmp, 'cfg.json');
  fs.writeFileSync(cfg, JSON.stringify({ dest, roots: [root], drives: { [drive]: { low_gb: 1e9, target_gb: 1e9 } }, min_idle_days: 90, min_file_mb: 1, state_dir: stateDir }));

  // not low on space: nothing to do unless steady mode, which moves idle data anyway (until target_gb is free)
  const base = JSON.parse(fs.readFileSync(cfg, 'utf8'));
  fs.writeFileSync(cfg, JSON.stringify({ ...base, drives: { [drive]: { low_gb: 0, target_gb: 1e9 } } }));
  assert.strictEqual(py(['plan', '--config', cfg]).units.length, 0);
  fs.writeFileSync(cfg, JSON.stringify({ ...base, drives: { [drive]: { low_gb: 0, target_gb: 1e9 } }, steady: true, yield_mb_s: 0 }));

  const plan = py(['plan', '--config', cfg]);
  assert.deepStrictEqual(plan.units.map((u) => path.basename(u.unit)), ['older_exp', 'old_exp']);   // oldest first, live_exp excluded
  assert.ok(fs.existsSync(path.join(root, 'older_exp', 'data.npz')), 'plan changes nothing');

  // loose files in a root move one by one; a folder that holds another root is not a unit itself
  const outer = path.join(tmp, 'outer');
  put(path.join(outer, 'big_old.bin'), 2 * MB, 300);
  put(path.join(outer, 'big_new.bin'), 2 * MB, 1);
  put(path.join(outer, 'inner', 'sub', 'x.bin'), 2 * MB, 300);
  fs.writeFileSync(cfg, JSON.stringify({ ...JSON.parse(fs.readFileSync(cfg, 'utf8')), roots: [outer, path.join(outer, 'inner')] }));
  const p2 = py(['plan', '--config', cfg]);
  assert.deepStrictEqual(p2.units.map((u) => [path.relative(tmp, u.unit), !!u.loose, u.files]).sort(),
    [['outer', true, 1], [path.join('outer', 'inner', 'sub'), false, 1]]);
  fs.writeFileSync(cfg, JSON.stringify({ ...JSON.parse(fs.readFileSync(cfg, 'utf8')), roots: [root] }));

  const run = py(['run', '--config', cfg]);
  assert.strictEqual(run.moved_files, 2);
  assert.strictEqual(run.failed.length, 0);
  const rel = (p) => path.join(dest, drive, p.slice(3));
  for (const f of [path.join(root, 'older_exp', 'data.npz'), path.join(root, 'old_exp', 'ckpt', 'model.pt')]) {
    assert.ok(!fs.existsSync(f), `local removed: ${f}`);
    assert.ok(fs.existsSync(rel(f)), `on NAS: ${f}`);
  }
  assert.ok(fs.existsSync(path.join(root, 'old_exp', 'train.py')));
  assert.ok(fs.existsSync(path.join(root, 'old_exp', 'tiny.bin')));
  assert.ok(fs.existsSync(path.join(root, 'live_exp', 'data.npz')));
  assert.match(fs.readFileSync(path.join(root, 'old_exp', '_NAS보관.txt'), 'utf8'), /model\.pt/);
  assert.strictEqual(fs.readFileSync(path.join(stateDir, 'manifest.jsonl'), 'utf8').trim().split('\n').length, 2);

  const back = py(['restore', path.join(root, 'old_exp'), '--config', cfg]);
  assert.strictEqual(back.restored, 1);
  assert.strictEqual(fs.statSync(path.join(root, 'old_exp', 'ckpt', 'model.pt')).size, 2 * MB);
  assert.ok(!fs.existsSync(path.join(root, 'older_exp', 'data.npz')), 'restore is per folder');

  const missing = JSON.parse(fs.readFileSync(cfg, 'utf8')); missing.dest = path.join(tmp, 'no-such-share');
  fs.writeFileSync(cfg, JSON.stringify(missing));
  const off = py(['run', '--config', cfg]);
  assert.strictEqual(off.ok, false);
  assert.ok(fs.existsSync(path.join(root, 'old_exp', 'ckpt', 'model.pt')), 'nothing deleted when the NAS is unreachable');
  fs.rmSync(tmp, { recursive: true, force: true });
});
