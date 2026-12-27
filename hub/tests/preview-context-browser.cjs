'use strict';
const assert = require('node:assert/strict');
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');
const fixture = require('./browser-fixture');
const { serve } = require('../artifacts');
const fs = require('node:fs'), path = require('node:path');

(async () => {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'hub-preview-'));
  const file = path.join(dir, 'preview.html');
  fs.writeFileSync(file, '<p>Preview</p><input>');
  const app = await fixture({list:()=>[],hidden:()=>new Set()}, (url, req, res) => {
    if (url.pathname !== '/api/artifact-file') return false;
    serve(req, res, file);
    return true;
  });
  let browser;
  try {
    browser = await chromium.launch({channel:'chrome', args:['--disable-gpu']});
    const page = await browser.newPage();
    page.setDefaultTimeout(3000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(app.url + '/?t=fixture');
    await page.evaluate(() => { window.copyText = text => { window.copied = text; }; });
    for (const modal of [true, false]) {
      await page.evaluate(modal => {
        const item = { kind:'html', path:'preview.html', name:'preview.html' };
        if (modal) return openArtifact('demo', item, '/api/artifact-file?session=demo', null);
        const rootEl = document.body.appendChild(document.createElement('div'));
        rootEl.style.cssText = 'position:fixed;inset:20px;z-index:80;background:white';
        ACH_PREVIEW.mountPreviewPane({rootEl,getSessionId:()=>'demo'}).openArtifact('demo', item);
      },modal);
      const frame = page.frameLocator('.artifact-html-surface iframe');
      const menu = page.locator('.art-ctx-menu');
      await frame.locator('p').click({button:'right'});
      await menu.waitFor();
      assert.equal(await menu.evaluate(m => m.contains(document.elementFromPoint(m.offsetLeft+10,m.offsetTop+10))), true);
      await page.keyboard.press('Escape');
      await menu.waitFor({state:'detached'});
      await frame.locator('p').click({button:'right'});
      await menu.waitFor();
      await frame.locator('p').click();
      await menu.waitFor({state:'detached'});
      await frame.locator('input').click({button:'right'});
      assert.equal(await menu.count(),0);
      if (modal) {
        await page.locator('#avTitle').click({button:'right'});
        await menu.getByText('경로 복사').click();
        await menu.waitFor({state:'detached'});
        assert.equal(await page.evaluate(() => window.copied), 'preview.html');
        await page.evaluate(()=>{window.copied=null});
        await page.locator('[data-av-more]').click();
        await page.locator('[data-av-copy]').click();
        assert.equal(await page.evaluate(()=>window.copied),'preview.html');
        await page.locator('#avClose').click();
      }
    }
    assert.deepEqual(errors, []);
    console.log('preview context menus OK');
  } finally {
    await browser?.close();
    await app.close();
    fs.unlinkSync(file);
    fs.rmdirSync(dir);
  }
})().catch(e => {console.error(e);process.exitCode=1});
