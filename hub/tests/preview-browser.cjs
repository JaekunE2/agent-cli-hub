'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { openPreview } = require('../preview-browser');
const { control } = require('../preview-control');
(async () => {
  const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'hub-preview-'));
  const file = path.join(root, 'index.html');
  fs.writeFileSync(file, '<!doctype html><html><head></head><body><button onclick="this.innerText=\'Done\'">Test</button></body></html>');
  let run;
  try {
    run = await openPreview(root, 'index.html', root);
    assert.equal((await fetch(run.site.url)).status, 404);
    const point = { x: 18, y: 16 };
    await control(run, { op: 'click', ...point });
    const { results } = await control(run, { op: 'check', value: 'Done' });
    assert.deepEqual(results.map(r => [r.passed, r.width]), [[true,1280],[true,390]]);
    await control(run, { op: 'pick', ...point });
    await control(run, { op: 'style', key: 'color', value: '#123456' });
    assert.equal(await run.page.locator('button').evaluate(e => getComputedStyle(e).color), 'rgb(18, 52, 86)');
    await control(run, { op: 'apply' });
    assert.match(fs.readFileSync(file, 'utf8'), /color: #123456/);
    await control(run, { op: 'style', key: 'padding', value: '8' });
    fs.appendFileSync(file, 'changed');
    await assert.rejects(control(run, { op: 'apply' }), /바뀌었/);
    await run.close(path.join(root, 'out.webm'));
    run = null;
    assert.ok(fs.statSync(path.join(root, 'out.webm')).size > 500);
    console.log('PASS isolated desktop/mobile replay, edit, conflict and video');
  } finally {
    await run?.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
