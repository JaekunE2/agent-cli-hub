'use strict';
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { createWorkspacePrefs } = require('../routes-workspace-prefs');

(async () => {
  const store = createWorkspacePrefs({});
  let shared = false;
  const app = await require('./browser-fixture')({list:()=>[], hidden:()=>new Set()}, async (url, req, res) => {
    if (url.pathname !== '/api/ui-prefs') return;
    const read = async () => {
      let data = '';
      for await (const chunk of req) data += chunk;
      return JSON.parse(data);
    };
    if (!shared) {
      res.end(JSON.stringify({ prefs:{style:'default',theme:'light'} }));
      return true;
    }
    return store.handle(url.pathname, url, req, res, read, (_, status, data) => {
      res.writeHead(status, {'Content-Type':'application/json'});
      res.end(JSON.stringify(data));
    });
  });
  const browser = await chromium.launch({args:['--disable-gpu']});
  try {
    const errors = [];
    for (const width of [320, 390, 760, 768, 1320]) {
      const p = await browser.newPage({viewport:{width,height:820},isMobile:width<500,hasTouch:width<500});
      p.setDefaultTimeout(6000);
      p.on('pageerror', e=>errors.push(e.message));
      await p.goto(app.url+'/?open=appearance');
      const select = p.locator('#hubTheme');
      if (!shared) {
        await select.selectOption('matrix');
        await p.waitForFunction(()=>localStorage.getItem('ach-matrix-pending'));
        await p.reload();
        await p.waitForSelector('#hubTheme');
        assert.equal(await select.inputValue(),'matrix');
        shared = true;
        await p.evaluate(()=>window.__hubSyncUiPrefs());
        await p.waitForFunction(()=>!localStorage.getItem('ach-matrix-pending'));
        assert.equal(store.saveUiPrefs({theme:'invalid'}).theme,'matrix');
      }
      await p.waitForFunction(()=>document.documentElement.dataset.theme==='matrix');
      assert.equal(await select.inputValue(),'matrix');
      assert(await p.getByRole('switch',{name:'버튼과 전송 효과'}).isVisible());
      assert(await p.locator('#hubStyle').isHidden());
      assert(await p.getByRole('combobox',{name:'숫자 비'}).isVisible());
      assert(await p.locator('.settings-index').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
      await p.goto(app.url+'/#home');
      await p.waitForSelector('.ax-land');
      assert.equal(await p.locator('canvas.ax-land:visible').count(),1);
      assert(await p.locator('.ax-land').evaluate(el=>{
        const hero=el.parentElement.getBoundingClientRect();
        const word=el.parentElement.querySelector('.ax-word').getBoundingClientRect();
        const btn=el.parentElement.querySelector('button').getBoundingClientRect();
        const hit=document.elementFromPoint(btn.x+btn.width/2,btn.y+btn.height/2);
        return word.bottom<=btn.top && word.right<hero.right && btn.bottom<=hero.bottom &&
          hit?.closest('button')===el.parentElement.querySelector('button') && getComputedStyle(el).pointerEvents==='none';
      }));
      assert.equal(await p.locator('.ax-rain').count(),1);
      for (const view of ['home','calendar','apps','gpu','projects','usage','vault','search']) {
        await p.evaluate(kind=>select({kind}),view);
        assert(await p.locator('#view').evaluate(el=>el.scrollWidth<=el.clientWidth+1),view+' '+width);
      }
    }
    assert.deepEqual(errors,[]);
    console.log('ASCII preferences and responsive layouts OK');
  } finally { await browser.close(); await app.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
