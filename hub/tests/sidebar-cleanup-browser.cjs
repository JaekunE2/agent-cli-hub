'use strict';
const assert = require('node:assert/strict');
const {chromium} = require(process.env.HUB_PLAYWRIGHT || 'playwright');

(async () => {
  const old = Date.now() - 7200000;
  const terms = [{id:'1', pid:123, exited:null, status:'idle', agent:'claude', startedAt:old, lastActivityAt:old},
    {id:'2', exited:0, agent:'codex'},
    {id:'3', pid:124, exited:null, status:'idle',agent:'codex',startedAt:old,lastActivityAt:old}];
  const calls = [];
  let ready = false;
  const app = await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()}, async (url, req, res) => {
    if (url.pathname === '/api/overview') {
      res.end(JSON.stringify({terms, live:[], consoles:[], services:{helper:{ok:ready}}}));
      return true;
    }
    if (req.method !== 'POST' || url.pathname !== '/api/term/cleanup') return false;
    let body = '';
    for await (const chunk of req) body += chunk;
    const target=JSON.parse(body);
    assert.notEqual(target.id,'3','unbound Codex cannot hibernate or fall through to cleanup');
    calls.push(target.cleanup);
    if (calls.length === 2) res.end('{"ok":false,"error":"retry test"}');
    else res.end('{"ok":true}');
    return true;
  });
  const browser = await chromium.launch({args:['--disable-gpu']});
  try {
    for (const width of [1200,360]) {
      ready = false;
      calls.length = 0;
      const p = await browser.newPage({viewport:{width,height:800}});
      p.setDefaultTimeout(7000);
      const errors = [];
      p.on('pageerror',e=>errors.push(e.message));
      await p.addInitScript(()=> {
        window.failures = [];
        window.addEventListener('unhandledrejection', e=>failures.push(e.reason.message));
      });
      await p.goto(app.url);
      await p.waitForFunction(()=>booted && state.terms.length===3);
      if (width===360) await p.click('#btnMenu');
      await p.click('[data-session-menu]');
      await p.getByRole('menuitem',{name:'터미널 정리'}).click();
      const box = p.locator('[data-clean-dormant]');
      assert.ok(await box.isDisabled());
      ready = true;
      await p.evaluate(()=>refreshOverview());
      await box.check();
      await p.click('[data-clean-confirm]');
      await p.getByText('retry test').waitFor();
      await p.click('[data-clean-confirm]');
      await box.waitFor({state:'detached'});
      await p.getByText('터미널 1개를 정리했습니다').first().waitFor();
      await p.evaluate(()=>new Promise(requestAnimationFrame));
      assert.deepEqual(calls,['exited','dormant','dormant']);
      assert.deepEqual(await p.evaluate(()=>failures),[]);
      assert.deepEqual(errors,[]);
    }
    console.log('PASS sidebar cleanup after helper recovery');
  } finally { await browser.close(); await app.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
