'use strict';
const assert = require('node:assert/strict');
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');
const fixture = require('./browser-fixture');

(async () => {
  let reads=0, writes=0;
  const app = await fixture({ list:()=>[], hidden:()=>new Set() }, (url,req,res)=>{
    if(url.pathname!=='/api/projects' || !url.searchParams.has('burst')) return;
    if(req.method==='GET') reads++; else writes++;
    res.writeHead(200,{'Content-Type':'application/json'});
    setTimeout(()=>res.end(JSON.stringify({items:[]})),75);
    return true;
  });
  const b = await chromium.launch({args:['--disable-gpu']});
  try {
    const page = await b.newPage();
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(()=>{
      window.terminalSockets = [];
      window.WebSocket = class extends WebSocket {
        constructor(...args) {
          super(...args);
          if(new URL(this.url).pathname==='/ws/term') window.terminalSockets.push(this);
        }
      };
    });
    await page.goto(app.url+'/?t=fixture&open=t:2&tab=screen');
    await page.waitForFunction(()=>booted && window.terminalSockets[0]?.readyState===1);
    await page.waitForTimeout(300);
    const isolated = await page.evaluate(async()=>{
      const path='/api/projects?burst=1';
      const results=await Promise.all(Array.from({length:4},()=>api(path)));
      results[0].items.push('local');
      await Promise.all([1,2].map(id=>api(path,{method:'POST',body:{id}})));
      await api(path);
      return results.slice(1).every(r=>!r.items.length);
    });
    assert.equal(isolated,true);
    assert.deepEqual([reads,writes],[2,2]);
    await page.evaluate(()=>terminalSockets[0].close());
    await page.waitForFunction(()=>terminalSockets[1]?.readyState===1,null,{timeout:6500});
    await page.waitForTimeout(600);
    assert.deepEqual(await page.evaluate(()=>terminalSockets.map(s=>s.readyState)),[3,1]);
    const ids = () => page.evaluate(()=>state.terms.map(t=>t.id));
    const before = await ids();
    assert.ok(before.length);
    await page.route('**/api/overview',r=>r.fulfill({status:502,json:{error:'offline'}}));
    await page.evaluate(()=>refreshOverview());
    assert.deepEqual(await ids(),before);
    assert.equal(await page.evaluate(()=>state.hubDown),true);
    await page.unroute('**/api/overview');
    await page.evaluate(()=>refreshOverview());
    assert.equal(await page.evaluate(()=>state.hubDown),false);
    let lookups=0;
    await page.route('**/api/term/new',r=>r.fulfill({status:502,json:{
      code:'CLI_START_FAILED',delivery:'not-sent',error:'fixture launch failed'
    }}));
    await page.route('**/api/term/launch',r=>{lookups++;return r.fulfill({status:409,json:{code:'TERMINAL_CHANGED'}});});
    const failure=await page.evaluate(async()=>{
      Object.assign(state.features,{launchReceipts:true,deliveryLookup:true});
      try { await api('/api/term/new',{method:'POST',body:{kind:'cmd'},requireOk:true}); }
      catch(e){return [e.message,e.delivery];}
    });
    assert.deepEqual(failure,['fixture launch failed','not-sent']);
    assert.equal(lookups,0);
    assert.deepEqual(errors,[]);
    console.log('PASS isolated concurrent reads, independent writes and terminal reconnect');
  } finally { await b.close(); await app.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
