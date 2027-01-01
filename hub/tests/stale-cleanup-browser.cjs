'use strict';
const assert = require('node:assert/strict');
const {chromium} = require(process.env.HUB_PLAYWRIGHT || 'playwright');

(async () => {
  const mtime = Date.now() - 40 * 86400000;
  const sessions = ['one','two','three'].map(sessionId => ({sessionId, title:sessionId.repeat(30), agent:'codex', mtime}));
  const sessionGroups = {groups:[{id:'g',name:'Group'}], assignments:{'sid:one':'g','sid:two':'g'}};
  const terms = [{id:'8', pid:800, agent:'codex', status:'idle', exited:null, startedAt:mtime, lastActivityAt:mtime}];
  const calls = [];
  const app = await require('./browser-fixture')({list:()=>[], hidden:()=>new Set()}, async (url,req,res) => {
    const data = {'/api/overview':{sessionGroups,terms},'/api/recent':{sessions}}[url.pathname];
    if (data) { res.end(JSON.stringify(data)); return true; }
    if (req.method !== 'POST' || !['/api/session/archive','/api/term/cleanup'].includes(url.pathname)) return false;
    let body = '';
    for await (const chunk of req) body += chunk;
    calls.push(JSON.parse(body));
    res.end('{"ok":true}');
    return true;
  });
  const browser = await chromium.launch({args:['--disable-gpu']});
  try {
    for (const width of [1280,360]) {
      calls.length = 0;
      const page = await browser.newPage({viewport:{width,height:800}});
      page.setDefaultTimeout(4000);
      page.on('pageerror',e=>{throw e;});
      await page.goto(app.url);
      await page.waitForFunction(()=>state.recent.length===3 && state.terms.length===1);
      if(width<500) await page.click('#btnMenu');
      const stale=page.locator('[data-sgrp-id="_stale_old"]');
      await stale.locator('[data-stale-fold]').first().click();
      assert.equal(await stale.locator('.srow[data-key]').count(),4);
      await stale.locator('[data-stale-clean]').click();
      await page.check('[data-all]');
      assert.equal(await page.locator('[data-row]:checked').count(),4);
      await page.uncheck('[data-group] >> nth=0');
      assert.equal(await page.locator('[data-row]:checked').count(),2);
      await page.uncheck('[data-row]:checked >> nth=0');
      assert.equal(await page.locator('[data-row]:checked').count(),1);
      assert.ok(await page.locator('.drw-body').evaluate(el=>el.scrollWidth<=el.clientWidth));
      await page.click('[data-run]');
      await page.click('.hub-confirm [value=cancel]');
      assert.equal(calls.length,0);
      await page.check('[data-all]');
      await page.click('[data-run]');
      await page.click('.hub-confirm [value=ok]');
      await page.waitForSelector('[data-run]',{state:'detached'});
      assert.deepEqual(calls.map(x=>x.action||x.cleanup).sort(),['archive','archive','archive','dormant']);
      assert.deepEqual(calls.filter(x=>x.action).map(x=>x.id).sort(),['one','three','two']);
      assert.deepEqual(calls.find(x=>x.cleanup),{id:'8',startedAt:mtime,cleanup:'dormant'});
      await page.evaluate(()=>{
        state.services = {helper:{ok:false}};
        openTerminalCleanup();
      });
      assert.ok(await page.locator('[data-clean-dormant]').isDisabled());
      await page.getByText(/프로세스 목록을 확인할 수 없어/).waitFor();
      assert.ok(await page.locator('[data-clean-confirm]').isDisabled());
    }
  } finally { await browser.close(); await app.close(); }
})()
