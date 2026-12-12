'use strict';
const assert = require('node:assert/strict');
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');
const { SearchIndex } = require('../searchindex');
(async () => {
  const id = 'aaaaaa11-bbbb-4000-8888-aaaaaaaaaaaa';
  const messages = Array.from({length: 15}, (_, i) => ({ role: i%2 ? 'user' : 'assistant', text: `배송 ${i} 확인` }));
  const doc = { id, title:'주문', agent:'codex', msgs:messages, cwd:'D:/work/queue', mtime: Date.now() };
  const index = Object.create(SearchIndex.prototype);
  index.docs = new Map([[id,doc],['other',{...doc,id:'other'}]]);
  assert.deepEqual(index.search('배송',{session:id,after:5,role:'user'}).map(r=>r.hits.map(h=>h.i)),[[7,9,11,13]]);
  assert.deepEqual(index.search('배송',{session:id,hidden:new Set([id])}),[]);
  const app = await require('./browser-fixture')({ list:()=>[], hidden:()=>new Set() }, (u, req, res) => {
    const json = data => { res.setHeader('Content-Type','application/json'); res.end(JSON.stringify(data)); return true; };
    if (u.pathname === '/api/search') {
      const params = u.searchParams;
      const sessions = index.search(params.get('q'), {session:params.get('session'),after:Number(params.get('after')??-1)});
      return json({ sessions, screens:[], ready:true, ms:1 });
    }
    if (u.pathname === '/api/transcript') return json({messages,total:15,size:15});
  });
  const browser = await chromium.launch({args:['--disable-gpu']});
  try {
    for (const width of [320,390,1280]) {
      const p = await browser.newPage({viewport:{width,height:812}});
      const errors=[];
      p.on('pageerror',e=>errors.push(e.message));
      p.setDefaultTimeout(4500);
      await p.goto(app.url+'/#home');
      await p.waitForFunction(()=>booted);
      await p.evaluate(()=>runSearch('배송'));
      await p.locator('.search-more summary').first().press('Enter');
      await p.locator('[data-page-hits]').first().press('Enter');
      await p.waitForFunction(()=>document.activeElement.dataset.at==='6');
      await p.keyboard.press('Enter');
      await p.waitForSelector('.msg.target');
      assert.match(await p.innerText('.msg.target'),/배송 6 확인/);
      await p.press('#btnBackRecent','Enter');
      await p.waitForFunction(()=>document.activeElement.dataset.at==='6');
      assert.ok(await p.locator('details[open] .hit').count()>=10);
      await p.click('#searchContext');
      await p.click('#resetSearch');
      assert.deepEqual(errors,[]);
      console.log('PASS search pagination, keyboard target, return focus',width);
      await p.close();
    }
  } finally { await browser.close(); await app.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
