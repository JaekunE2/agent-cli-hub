'use strict';
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const { detectTestCommand, runPreReviewChecks } = require('../project-autopilot');
const { testEnv } = require('../project-check-env');

test('a nested npm test can read matching local modules, without installing or changing the checkout', async t => {
  const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'hub-env-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const source = path.join(root, 'main'), cwd = path.join(root, 'detached');
  for (const dest of [source, cwd]) {
    fs.mkdirSync(path.join(dest, 'hub'), { recursive: true });
    fs.writeFileSync(path.join(dest, 'hub', 'package.json'), JSON.stringify({ scripts: { test: 'node test.cjs' } }));
    fs.writeFileSync(path.join(dest, 'hub', 'test.cjs'), "require('hub-fixture-only')");
  }
  const moduleDir = path.join(source, 'hub', 'node_modules', 'hub-fixture-only');
  fs.mkdirSync(moduleDir, { recursive: true });
  fs.writeFileSync(path.join(moduleDir, 'index.js'), "console.log('MATCHING_PACKAGE')");
  const before = process.env.NODE_PATH;
  const result = await runPreReviewChecks(cwd, {}, source);
  assert.equal(result.ok, true, result.output);
  assert.match(result.output, /MATCHING_PACKAGE/);
  assert.equal(process.env.NODE_PATH, before);
  assert.ok(!fs.existsSync(path.join(cwd, 'hub', 'node_modules')));
  const lookup = () => testEnv(cwd, source, detectTestCommand(cwd));
  fs.writeFileSync(path.join(cwd, 'hub', 'package-lock.json'), '{}');
  assert.deepEqual(lookup(), {});
  fs.writeFileSync(path.join(source, 'hub', 'package-lock.json'), '{}');
  assert.ok(lookup().NODE_PATH);
  fs.appendFileSync(path.join(cwd, 'hub', 'package.json'), ' ');
  assert.deepEqual(lookup(), {});
});
